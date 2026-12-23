import { realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, parse, relative, resolve, sep } from "node:path";
import type { BridgeErrorCode, FolderOperation } from "../../../shared/bridge/protocol";
import { classifyCommand } from "../../../shared/commands";
import type { GrantedRoot, Grants } from "./grants";

/**
 * The bridge's own policy (ADR 0011). It runs on the device for every operation and doesn't trust
 * the server or the model: a folder must be granted, paths must stay inside it after symlinks are
 * followed, secrets are never readable, and only commands the person listed can run.
 */

export type PolicyDecision<T> = { ok: true; value: T } | { ok: false; code: BridgeErrorCode; error: string };

const deny = <T>(code: BridgeErrorCode, error: string): PolicyDecision<T> => ({ ok: false, code, error });

/** Names that hold credentials or that only git itself should touch. */
const PROTECTED_SEGMENTS = new Set([".git", ".ssh", ".aws", ".gnupg", ".azure", ".kube", ".docker", ".config/gcloud"]);
const PROTECTED_FILES: RegExp[] = [
  /^\.env(\..+)?$/i,
  /\.(pem|key|p12|pfx|jks|keystore|kdbx)$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i,
  /^\.(npmrc|netrc|pypirc|git-credentials)$/i,
  /^credentials(\.json)?$/i,
  /^secrets?\.(json|ya?ml|toml)$/i,
];
const ALLOWED_DESPITE_PATTERN = /^\.env\.(example|sample|template)$/i;

export function isProtectedPath(relPath: string): boolean {
  const parts = relPath.split(/[\\/]+/).filter((p) => p && p !== ".");
  return parts.some((p, i) => [p, windowsName(p)].some((name) => PROTECTED_SEGMENTS.has(name.toLowerCase()) || (i === parts.length - 1 && isProtectedFile(name))));
}

const isProtectedFile = (name: string) => !ALLOWED_DESPITE_PATTERN.test(name) && PROTECTED_FILES.some((re) => re.test(name));

/** The file Windows opens for this name: it reads "name:stream" as "name" and drops trailing dots and spaces. */
const windowsName = (name: string) => name.replace(/:.*$/, "").replace(/[. ]+$/, "");

export function findRoot(grants: Grants, name: string): PolicyDecision<GrantedRoot> {
  const root = grants.roots.find((r) => r.name === name);
  return root ? { ok: true, value: root } : deny("not_granted", `No folder named "${name}" is shared on this computer.`);
}

function within(base: string, target: string): boolean {
  const rel = relative(base, target);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/** A whole disk, or a folder that holds the person's home folder. Too much to share. */
export function tooBroad(path: string, home: string): boolean {
  return parse(path).root === path || within(path, home);
}

/** The real path of `p`, or of its nearest existing ancestor joined with the rest. */
function realpathLenient(p: string): string {
  let current = p;
  const tail: string[] = [];
  for (;;) {
    try {
      return resolve(realpathSync.native(current), ...tail.reverse());
    } catch {
      const parent = dirname(current);
      if (parent === current) return p;
      tail.push(basename(current));
      current = parent;
    }
  }
}

/** Resolves a path relative to a granted folder, refusing anything that leaves it. */
export function resolveInRoot(root: GrantedRoot, relPath: string): PolicyDecision<{ abs: string; rel: string }> {
  if (relPath.includes("\0")) return deny("invalid", "Bad path.");
  if (isAbsolute(relPath) || /^[A-Za-z]:/.test(relPath)) return deny("outside_root", "Use a path relative to the shared folder.");
  const base = realpathLenient(root.path);
  const abs = resolve(base, relPath);
  if (!within(base, abs)) return deny("outside_root", "That path is outside the shared folder.");
  // Follow symlinks: a link inside the folder must not lead outside it.
  const real = realpathLenient(abs);
  if (!within(base, real)) return deny("outside_root", "That path links outside the shared folder.");
  const rel = relative(base, abs).split(sep).join("/") || ".";
  // The real path too: a link, or a short Windows name such as GIT~1, can stand for a protected file.
  if (isProtectedPath(rel) || isProtectedPath(relative(base, real))) return deny("protected_path", "That file holds credentials or git internals, which the bridge never shares.");
  return { ok: true, value: { abs, rel } };
}

/** True when `argv` matches a granted command exactly, or extends one that ends in "...". */
export function commandAllowed(root: GrantedRoot, argv: readonly string[]): boolean {
  return root.commands.some((granted) => {
    const open = granted.at(-1) === "...";
    const fixed = open ? granted.slice(0, -1) : granted;
    if (open ? argv.length < fixed.length : argv.length !== fixed.length) return false;
    return fixed.every((part, i) => argv[i] === part);
  });
}

/** Checks an operation against the grants before anything runs. */
export function authorise(grants: Grants, op: FolderOperation): PolicyDecision<GrantedRoot> {
  const found = findRoot(grants, op.root);
  if (!found.ok) return found;
  const root = found.value;
  switch (op.op) {
    case "fs.list":
    case "fs.read":
    case "fs.search":
      return found;
    case "fs.write":
      return root.write ? found : deny("not_granted", `Writing isn't allowed in "${root.name}". The person can allow it with: clara-bridge grant ${root.name} <path> --write`);
    case "cmd.run":
      return commandAllowed(root, op.argv)
        ? found
        : deny("not_granted", `"${op.argv.join(" ")}" isn't an allowed command in "${root.name}". The person can allow it with: clara-bridge allow ${root.name} -- ${op.argv.join(" ")}`);
    case "cmd.shell":
      if (!root.shell) return deny("not_granted", `A shell isn't allowed in "${root.name}". The person can allow it by sharing the folder again with --shell.`);
      return classifyCommand(op.command) === "destructive" ? deny("not_granted", "The bridge never runs commands that wipe or shut down the computer.") : found;
    case "git.status":
    case "git.diff":
    case "git.log":
      return root.git ? found : deny("not_granted", `Git isn't allowed in "${root.name}".`);
    case "git.branch":
    case "git.commit":
      return root.git && root.write ? found : deny("not_granted", `Branching and committing need git and write access in "${root.name}".`);
    case "git.push":
      return root.git && root.gitPush ? found : deny("not_granted", `Pushing isn't allowed from "${root.name}".`);
  }
}

/** Environment for commands Clara runs: the person's PATH and locale, without their secrets. */
export function scrubbedEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) continue;
    if (/(TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|PRIVATE|CREDENTIAL|SESSION|COOKIE|AUTH)/i.test(k)) continue;
    if (/^(AWS|AZURE|GOOGLE|GCP|GH|GITHUB|OPENAI|ANTHROPIC|VERCEL|NPM_CONFIG)_/i.test(k)) continue;
    out[k] = v;
  }
  out.GIT_TERMINAL_PROMPT = "0";
  out.CI = out.CI ?? "1";
  return out;
}
