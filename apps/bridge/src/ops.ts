import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, open, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { type BridgeOperation, type BridgeResult, isScreenOperation } from "../../../shared/bridge/protocol";
import type { GrantedRoot, Grants } from "./grants";
import type { ScreenControl } from "./screen/control";
import { type Program, powershellArgv, powershellCommand, systemProgram, windowsProgram } from "./programs";
import { authorise, isProtectedPath, resolveInRoot, scrubbedEnv } from "./policy";

/**
 * Runs one authorised operation on this computer. Commands and git run as argv, without a shell,
 * with a scrubbed environment, a timeout and capped output. Only `cmd.shell` uses the computer's
 * shell, and only in a folder the person shared with --shell.
 */

const WINDOWS = process.platform === "win32";

export const OP_LIMITS = {
  listEntries: 500,
  searchFiles: 5000,
  searchMatches: 100,
  searchFileBytes: 1_000_000,
  commandTimeoutMs: 120_000,
  outputBytes: 64_000,
} as const;

const SKIP_DIRS = new Set([".git", "node_modules", ".next", "dist", "build", ".venv", "__pycache__", ".turbo", ".cache", "target"]);

const fail = (code: Extract<BridgeResult, { ok: false }>["code"], error: string): BridgeResult => ({ ok: false, code, error });
const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
const isBinary = (buf: Buffer) => buf.subarray(0, 8000).includes(0);

export interface RunOutput {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  truncated: boolean;
}

/** Spawns argv without a shell and collects capped output. */
export function runArgv(argv: readonly string[], cwd: string, timeoutMs: number = OP_LIMITS.commandTimeoutMs): Promise<RunOutput> {
  return new Promise((resolvePromise) => {
    const env = scrubbedEnv(process.env);
    let program: Program;
    try {
      program = WINDOWS ? windowsProgram(argv, cwd, env) : { file: argv[0]!, args: argv.slice(1) };
    } catch (e) {
      return resolvePromise({ exitCode: null, stdout: "", stderr: e instanceof Error ? e.message : String(e), timedOut: false, truncated: false });
    }
    const child = spawn(program.file, program.args, { cwd, env, shell: false, stdio: ["ignore", "pipe", "pipe"], detached: !WINDOWS, windowsHide: true, windowsVerbatimArguments: program.verbatim ?? false });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let outBytes = 0;
    let errBytes = 0;
    let truncated = false;
    let timedOut = false;
    const take = (chunks: Buffer[], size: number, chunk: Buffer): number => {
      const room = OP_LIMITS.outputBytes - size;
      if (room <= 0) {
        truncated = true;
        return size;
      }
      if (chunk.length > room) truncated = true;
      chunks.push(chunk.subarray(0, room));
      return size + Math.min(room, chunk.length);
    };
    child.stdout.on("data", (c: Buffer) => (outBytes = take(out, outBytes, c)));
    child.stderr.on("data", (c: Buffer) => (errBytes = take(err, errBytes, c)));
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        // End everything it started too, so nothing lingers.
        if (child.pid && WINDOWS) spawn(systemProgram("taskkill.exe"), ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore", windowsHide: true }).on("error", () => child.kill());
        else if (child.pid) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    }, timeoutMs);
    child.on("error", (e) => {
      clearTimeout(timer);
      resolvePromise({ exitCode: null, stdout: "", stderr: e.message, timedOut: false, truncated: false });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolvePromise({ exitCode: code, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8"), timedOut, truncated });
    });
  });
}

async function git(root: GrantedRoot, args: string[]): Promise<RunOutput> {
  // -c options keep git from prompting or paging; the person's own config, identity and hooks apply.
  return runArgv(["git", "-c", "core.pager=cat", "-c", "color.ui=false", ...args], root.path, 60_000);
}

async function gitOk(root: GrantedRoot, args: string[]): Promise<{ ok: true; out: string } | { ok: false; result: BridgeResult }> {
  const r = await git(root, args);
  if (r.exitCode === 0) return { ok: true, out: r.stdout };
  return { ok: false, result: fail(r.timedOut ? "timeout" : "failed", (r.stderr || r.stdout || "git failed").trim().slice(0, 4000)) };
}

async function currentBranch(root: GrantedRoot): Promise<string | null> {
  const r = await git(root, ["symbolic-ref", "--quiet", "--short", "HEAD"]);
  return r.exitCode === 0 ? r.stdout.trim() : null;
}

/** The repository's default branch: origin's HEAD when known, else main/master. */
async function defaultBranches(root: GrantedRoot): Promise<Set<string>> {
  const names = new Set(["main", "master"]);
  const r = await git(root, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
  if (r.exitCode === 0) names.add(r.stdout.trim().replace(/^origin\//, ""));
  return names;
}

function parseStatus(out: string) {
  const lines = out.split("\n").filter(Boolean);
  const head = lines[0]?.startsWith("## ") ? lines.shift()!.slice(3) : "";
  const branch = head.split("...")[0] ?? "";
  const ahead = /ahead (\d+)/.exec(head)?.[1];
  const behind = /behind (\d+)/.exec(head)?.[1];
  return {
    branch,
    ahead: ahead ? Number(ahead) : 0,
    behind: behind ? Number(behind) : 0,
    files: lines.slice(0, 500).map((l) => ({ status: l.slice(0, 2), path: l.slice(3) })),
    clean: lines.length === 0,
  };
}

async function writeAtomic(abs: string, content: string): Promise<void> {
  await mkdir(dirname(abs), { recursive: true });
  const tmp = `${abs}.clara-${randomBytes(6).toString("hex")}.tmp`;
  try {
    await writeFile(tmp, content, { flag: "wx" });
    await rename(tmp, abs);
  } catch (e) {
    await unlink(tmp).catch(() => undefined);
    throw e;
  }
}

async function search(start: { abs: string; rel: string }, query: string) {
  const needle = query.toLowerCase();
  const matches: { path: string; line: number; text: string }[] = [];
  let files = 0;
  const stack = [start.abs];
  while (stack.length > 0 && files < OP_LIMITS.searchFiles && matches.length < OP_LIMITS.searchMatches) {
    const dir = stack.pop()!;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const abs = join(dir, e.name);
      const rel = join(start.rel, relative(start.abs, abs)).split(sep).join("/");
      if (e.isSymbolicLink() || isProtectedPath(rel)) continue;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) stack.push(abs);
        continue;
      }
      if (!e.isFile()) continue;
      files++;
      const info = await stat(abs).catch(() => null);
      if (!info || info.size > OP_LIMITS.searchFileBytes) continue;
      const buf = await readFile(abs).catch(() => null);
      if (!buf || isBinary(buf)) continue;
      const lines = buf.toString("utf8").split(/\r?\n/);
      for (let i = 0; i < lines.length && matches.length < OP_LIMITS.searchMatches; i++) {
        if (lines[i]!.toLowerCase().includes(needle)) matches.push({ path: rel, line: i + 1, text: lines[i]!.slice(0, 300) });
      }
    }
  }
  return { matches, filesScanned: files, complete: stack.length === 0 && matches.length < OP_LIMITS.searchMatches };
}

export async function runOperation(grants: Grants, op: BridgeOperation, screen?: ScreenControl): Promise<BridgeResult> {
  if (isScreenOperation(op)) return screen ? screen.run(grants, op) : fail("failed", "Screen control isn't available here.");
  const allowed = authorise(grants, op);
  if (!allowed.ok) return fail(allowed.code, allowed.error);
  const root = allowed.value;
  try {
    switch (op.op) {
      case "fs.list": {
        const p = resolveInRoot(root, op.path);
        if (!p.ok) return fail(p.code, p.error);
        const entries = await readdir(p.value.abs, { withFileTypes: true }).catch(() => null);
        if (!entries) return fail("not_found", `No folder at ${op.path}.`);
        const items = entries
          .filter((e) => !isProtectedPath(p.value.rel === "." ? e.name : `${p.value.rel}/${e.name}`))
          .slice(0, OP_LIMITS.listEntries)
          .map((e) => ({ name: e.name, type: e.isDirectory() ? "dir" : e.isSymbolicLink() ? "link" : "file" }));
        return { ok: true, data: { path: p.value.rel, entries: items, truncated: entries.length > OP_LIMITS.listEntries } };
      }
      case "fs.read": {
        const p = resolveInRoot(root, op.path);
        if (!p.ok) return fail(p.code, p.error);
        const info = await stat(p.value.abs).catch(() => null);
        if (!info?.isFile()) return fail("not_found", `No file at ${op.path}.`);
        const handle = await open(p.value.abs, "r");
        try {
          const buf = Buffer.alloc(Math.min(info.size, op.maxBytes));
          await handle.read(buf, 0, buf.length, 0);
          if (isBinary(buf)) return { ok: true, data: { path: p.value.rel, binary: true, size: info.size } };
          const whole = info.size <= op.maxBytes;
          return {
            ok: true,
            data: { path: p.value.rel, size: info.size, content: buf.toString("utf8"), truncated: !whole, sha256: whole ? sha256(buf) : undefined },
          };
        } finally {
          await handle.close();
        }
      }
      case "fs.search": {
        const p = resolveInRoot(root, op.path);
        if (!p.ok) return fail(p.code, p.error);
        return { ok: true, data: await search(p.value, op.query) };
      }
      case "fs.write": {
        const p = resolveInRoot(root, op.path);
        if (!p.ok) return fail(p.code, p.error);
        const existing = await readFile(p.value.abs).catch((e: NodeJS.ErrnoException) => (e.code === "ENOENT" ? null : Promise.reject(e)));
        if (existing !== null) {
          if (!op.expectedSha256) return fail("conflict", `${op.path} already exists. Read it first and pass its sha256 to replace it.`);
          if (sha256(existing) !== op.expectedSha256) return fail("conflict", `${op.path} changed since Clara read it. Read it again before writing.`);
        }
        await writeAtomic(p.value.abs, op.content);
        return { ok: true, data: { path: p.value.rel, created: existing === null, sha256: sha256(op.content), bytes: Buffer.byteLength(op.content) } };
      }
      case "cmd.run": {
        const p = resolveInRoot(root, op.cwd);
        if (!p.ok) return fail(p.code, p.error);
        const r = await runArgv(op.argv, p.value.abs);
        return { ok: true, data: { argv: op.argv, cwd: p.value.rel, ...r } };
      }
      case "cmd.shell": {
        const p = resolveInRoot(root, op.cwd);
        if (!p.ok) return fail(p.code, p.error);
        const r = await runArgv(WINDOWS ? powershellArgv(powershellCommand(op.command)) : ["/bin/sh", "-c", op.command], p.value.abs);
        return { ok: true, data: { command: op.command, cwd: p.value.rel, ...r } };
      }
      case "git.status": {
        const r = await gitOk(root, ["status", "--porcelain=v1", "-b", "--untracked-files=normal"]);
        return r.ok ? { ok: true, data: parseStatus(r.out) } : r.result;
      }
      case "git.diff": {
        const args = ["diff", ...(op.staged ? ["--staged"] : []), "--stat", "--patch"];
        if (op.path !== undefined) {
          const p = resolveInRoot(root, op.path);
          if (!p.ok) return fail(p.code, p.error);
          args.push("--", p.value.rel);
        }
        const r = await git(root, args);
        if (r.exitCode !== 0) return fail("failed", r.stderr.trim().slice(0, 4000));
        return { ok: true, data: { diff: r.stdout, truncated: r.truncated } };
      }
      case "git.log": {
        const r = await gitOk(root, ["log", `-n${op.limit}`, "--date=short", "--pretty=format:%h%x09%an%x09%ad%x09%s"]);
        if (!r.ok) return r.result;
        const commits = r.out.split("\n").filter(Boolean).map((l) => {
          const [hash, author, date, ...subject] = l.split("\t");
          return { hash, author, date, subject: subject.join("\t") };
        });
        return { ok: true, data: { commits } };
      }
      case "git.branch": {
        const valid = await git(root, ["check-ref-format", "--branch", op.name]);
        if (valid.exitCode !== 0) return fail("invalid", `"${op.name}" isn't a valid branch name.`);
        if ((await git(root, ["rev-parse", "--verify", "--quiet", `refs/heads/${op.name}`])).exitCode === 0) {
          return fail("conflict", `Branch ${op.name} already exists. Pick another name.`);
        }
        // switch -c carries uncommitted changes onto the new branch; nothing is discarded.
        const r = await gitOk(root, ["switch", "-c", op.name]);
        return r.ok ? { ok: true, data: { branch: op.name } } : r.result;
      }
      case "git.commit": {
        const branch = await currentBranch(root);
        if (!branch) return fail("conflict", "HEAD is detached. Create a branch first.");
        if ((await defaultBranches(root)).has(branch)) return fail("conflict", `Clara doesn't commit to ${branch}. Create a branch first.`);
        const files: string[] = [];
        for (const f of op.files) {
          const p = resolveInRoot(root, f);
          if (!p.ok) return fail(p.code, `${f}: ${p.error}`);
          files.push(p.value.rel);
        }
        const add = await gitOk(root, ["add", "--", ...files]);
        if (!add.ok) return add.result;
        // Commit only the named files; anything else the person has staged or changed stays as it was.
        const commit = await gitOk(root, ["commit", "-m", op.message, "--", ...files]);
        if (!commit.ok) return commit.result;
        const head = await gitOk(root, ["rev-parse", "--short", "HEAD"]);
        return { ok: true, data: { branch, commit: head.ok ? head.out.trim() : null, files } };
      }
      case "git.push": {
        const branch = await currentBranch(root);
        if (!branch) return fail("conflict", "HEAD is detached.");
        if ((await defaultBranches(root)).has(branch)) return fail("conflict", `Clara doesn't push to ${branch}.`);
        const r = await gitOk(root, ["push", "--porcelain", "-u", "origin", `refs/heads/${branch}:refs/heads/${branch}`]);
        return r.ok ? { ok: true, data: { branch, remote: "origin" } } : r.result;
      }
    }
  } catch (e) {
    return fail("failed", e instanceof Error ? e.message.slice(0, 2000) : "Operation failed.");
  }
}
