import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { Grants } from "../apps/bridge/src/grants";
import { runOperation } from "../apps/bridge/src/ops";
import type { BridgeOperation } from "../shared/bridge/protocol";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@e", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@e" } });

describe("bridge operations", { timeout: 30_000 }, () => {
  let dir: string;
  let grants: Grants;
  const run = (op: BridgeOperation) => runOperation(grants, op);

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "bridge-ops-"));
    sh(dir, "init", "-q", "-b", "main");
    sh(dir, "config", "user.name", "Test");
    sh(dir, "config", "user.email", "test@example.com");
    writeFileSync(join(dir, "README.md"), "hello world\n");
    writeFileSync(join(dir, ".env"), "SECRET=1\n");
    sh(dir, "add", "README.md");
    sh(dir, "commit", "-qm", "init");
    grants = {
      roots: [{ name: "app", path: dir, write: true, git: true, gitPush: false, commands: [["node", "-e", "..."]] }],
    };
  });

  it("lists, reads and searches without exposing secrets", async () => {
    const list = await run({ op: "fs.list", root: "app", path: "." });
    expect(list.ok && (list.data as { entries: { name: string }[] }).entries.map((e) => e.name)).toEqual(["README.md"]);
    const read = await run({ op: "fs.read", root: "app", path: "README.md", maxBytes: 1000 });
    expect(read).toMatchObject({ ok: true, data: { content: "hello world\n", sha256: sha("hello world\n") } });
    expect(await run({ op: "fs.read", root: "app", path: ".env", maxBytes: 1000 })).toMatchObject({ ok: false, code: "protected_path" });
    const found = await run({ op: "fs.search", root: "app", query: "HELLO", path: "." });
    expect(found.ok && (found.data as { matches: unknown[] }).matches).toEqual([{ path: "README.md", line: 1, text: "hello world" }]);
    const secret = await run({ op: "fs.search", root: "app", query: "SECRET", path: "." });
    expect(secret.ok && (secret.data as { matches: unknown[] }).matches).toEqual([]);
  });

  it("creates files, and only replaces the version Clara read", async () => {
    expect(await run({ op: "fs.write", root: "app", path: "src/a.ts", content: "export {};\n" })).toMatchObject({ ok: true, data: { created: true } });
    expect(await run({ op: "fs.write", root: "app", path: "README.md", content: "x" })).toMatchObject({ ok: false, code: "conflict" });
    writeFileSync(join(dir, "README.md"), "edited by the person\n");
    expect(await run({ op: "fs.write", root: "app", path: "README.md", content: "x", expectedSha256: sha("hello world\n") })).toMatchObject({ ok: false, code: "conflict" });
    expect(readFileSync(join(dir, "README.md"), "utf8")).toBe("edited by the person\n");
    expect(await run({ op: "fs.write", root: "app", path: "README.md", content: "new\n", expectedSha256: sha("edited by the person\n") })).toMatchObject({ ok: true });
    grants.roots[0]!.write = false;
    expect(await run({ op: "fs.write", root: "app", path: "b.ts", content: "" })).toMatchObject({ ok: false, code: "not_granted" });
  });

  it("runs only granted commands, without a shell or secrets", async () => {
    process.env.CLARA_TEST_TOKEN = "leak";
    const r = await run({ op: "cmd.run", root: "app", argv: ["node", "-e", "console.log(process.env.CLARA_TEST_TOKEN ?? 'clean'); process.exit(3)"], cwd: "." });
    delete process.env.CLARA_TEST_TOKEN;
    expect(r).toMatchObject({ ok: true, data: { exitCode: 3, stdout: "clean\n" } });
    expect(await run({ op: "cmd.run", root: "app", argv: ["sh", "-c", "echo hi"], cwd: "." })).toMatchObject({ ok: false, code: "not_granted" });
  });

  it("uses a shell only where the person allowed one", async () => {
    const op = { op: "cmd.shell", root: "app", command: "echo a | tr a b", cwd: "." } as const;
    expect(await run(op)).toMatchObject({ ok: false, code: "not_granted" });
    grants.roots[0]!.shell = true;
    expect(await run(op)).toMatchObject({ ok: true, data: { exitCode: 0, stdout: expect.stringMatching(/^b\r?\n$/) } });
  });

  it("branches and commits only the named files, never on main", async () => {
    writeFileSync(join(dir, "a.txt"), "a\n");
    writeFileSync(join(dir, "unrelated.txt"), "keep me uncommitted\n");
    expect(await run({ op: "git.commit", root: "app", message: "m", files: ["a.txt"] })).toMatchObject({ ok: false, code: "conflict" });
    expect(await run({ op: "git.branch", root: "app", name: "clara/feature" })).toMatchObject({ ok: true });
    expect(await run({ op: "git.branch", root: "app", name: "clara/feature" })).toMatchObject({ ok: false, code: "conflict" });
    expect(await run({ op: "git.branch", root: "app", name: "bad..name" })).toMatchObject({ ok: false, code: "invalid" });
    expect(await run({ op: "git.commit", root: "app", message: "feat: add a", files: [".env"] })).toMatchObject({ ok: false, code: "protected_path" });
    const c = await run({ op: "git.commit", root: "app", message: "feat: add a", files: ["a.txt"] });
    expect(c).toMatchObject({ ok: true, data: { branch: "clara/feature", files: ["a.txt"] } });
    const status = await run({ op: "git.status", root: "app" });
    expect(status.ok && (status.data as { branch: string; files: { path: string }[] })).toMatchObject({ branch: "clara/feature" });
    expect(status.ok && (status.data as { files: { path: string }[] }).files.map((f) => f.path)).toContain("unrelated.txt");
    const log = await run({ op: "git.log", root: "app", limit: 5 });
    expect(log.ok && (log.data as { commits: { subject: string }[] }).commits.map((x) => x.subject)).toEqual(["feat: add a", "init"]);
    expect(await run({ op: "git.push", root: "app" })).toMatchObject({ ok: false, code: "not_granted" });
  });

  it("shows diffs", async () => {
    writeFileSync(join(dir, "README.md"), "hello there\n");
    const d = await run({ op: "git.diff", root: "app", staged: false });
    expect(d.ok && (d.data as { diff: string }).diff).toContain("+hello there");
  });
});
