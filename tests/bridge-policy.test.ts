import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { GrantedRoot, Grants } from "../apps/bridge/src/grants";
import { authorise, commandAllowed, isProtectedPath, resolveInRoot, scrubbedEnv } from "../apps/bridge/src/policy";

function sandbox() {
  const base = mkdtempSync(join(tmpdir(), "bridge-policy-"));
  const app = join(base, "app");
  const outside = join(base, "outside");
  mkdirSync(join(app, "src"), { recursive: true });
  mkdirSync(outside);
  writeFileSync(join(outside, "secret.txt"), "nope");
  symlinkSync(outside, join(app, "escape"));
  symlinkSync(join(app, "src"), join(app, "inner"));
  return { app, outside };
}

const rootAt = (path: string, extra: Partial<GrantedRoot> = {}): GrantedRoot => ({ name: "app", path, write: false, git: false, gitPush: false, commands: [], ...extra });

describe("resolveInRoot", () => {
  const { app } = sandbox();
  const root = rootAt(app);

  it("allows paths inside the folder, including new files and inner links", () => {
    expect(resolveInRoot(root, "src/new.ts")).toMatchObject({ ok: true, value: { rel: "src/new.ts" } });
    expect(resolveInRoot(root, ".")).toMatchObject({ ok: true, value: { rel: "." } });
    expect(resolveInRoot(root, "inner/x.ts").ok).toBe(true);
  });

  it("refuses escapes by .., absolute paths and symlinks", () => {
    expect(resolveInRoot(root, "../outside/secret.txt")).toMatchObject({ ok: false, code: "outside_root" });
    expect(resolveInRoot(root, "/etc/passwd")).toMatchObject({ ok: false, code: "outside_root" });
    expect(resolveInRoot(root, "escape/secret.txt")).toMatchObject({ ok: false, code: "outside_root" });
    expect(resolveInRoot(root, "escape/new-file")).toMatchObject({ ok: false, code: "outside_root" });
    expect(resolveInRoot(root, "src/\0x")).toMatchObject({ ok: false, code: "invalid" });
  });

  it("never shares credentials or git internals", () => {
    for (const p of [".env", ".env.local", "config/.env.production", ".git/config", "keys/server.pem", "id_ed25519", ".npmrc", "deploy/credentials.json", ".ssh/known_hosts"]) {
      expect(isProtectedPath(p)).toBe(true);
      expect(resolveInRoot(root, p)).toMatchObject({ ok: false, code: "protected_path" });
    }
    expect(isProtectedPath(".env.example")).toBe(false);
    expect(isProtectedPath("src/keyboard.ts")).toBe(false);
  });
});

describe("authorise", () => {
  const grants: Grants = {
    roots: [
      rootAt("/tmp/app", { commands: [["npm", "test"], ["npx", "vitest", "run", "..."]] }),
      rootAt("/tmp/rw", { name: "rw", write: true, git: true }),
    ],
  };

  it("needs the folder to be shared", () => {
    expect(authorise(grants, { op: "fs.list", root: "nope", path: "." })).toMatchObject({ ok: false, code: "not_granted" });
    expect(authorise(grants, { op: "fs.read", root: "app", path: "a", maxBytes: 10 }).ok).toBe(true);
  });

  it("needs write, git and push grants for those operations", () => {
    expect(authorise(grants, { op: "fs.write", root: "app", path: "a", content: "" }).ok).toBe(false);
    expect(authorise(grants, { op: "fs.write", root: "rw", path: "a", content: "" }).ok).toBe(true);
    expect(authorise(grants, { op: "git.status", root: "app" }).ok).toBe(false);
    expect(authorise(grants, { op: "git.commit", root: "rw", message: "m", files: ["a"] }).ok).toBe(true);
    expect(authorise(grants, { op: "git.push", root: "rw" }).ok).toBe(false);
  });

  it("only runs listed commands", () => {
    const root = grants.roots[0]!;
    expect(commandAllowed(root, ["npm", "test"])).toBe(true);
    expect(commandAllowed(root, ["npm", "test", "--", "--watch"])).toBe(false);
    expect(commandAllowed(root, ["npx", "vitest", "run", "tests/a.test.ts"])).toBe(true);
    expect(commandAllowed(root, ["npx", "vitest"])).toBe(false);
    expect(commandAllowed(root, ["bash", "-c", "npm test"])).toBe(false);
    expect(authorise(grants, { op: "cmd.run", root: "app", argv: ["rm", "-rf", "."], cwd: "." })).toMatchObject({ ok: false, code: "not_granted" });
  });
});

describe("scrubbedEnv", () => {
  it("drops secrets and keeps PATH", () => {
    const env = scrubbedEnv({ PATH: "/usr/bin", GITHUB_TOKEN: "x", AWS_PROFILE: "p", MY_API_KEY: "k", HOME: "/h", LANG: "en" });
    expect(env).toMatchObject({ PATH: "/usr/bin", HOME: "/h", LANG: "en", GIT_TERMINAL_PROMPT: "0" });
    expect(env.GITHUB_TOKEN).toBeUndefined();
    expect(env.AWS_PROFILE).toBeUndefined();
    expect(env.MY_API_KEY).toBeUndefined();
  });
});

describe("shell commands", () => {
  // Checked against the policy alone, so nothing runs even if this test fails.
  it("refuses to wipe or shut down the computer, whatever the grant", () => {
    const grants: Grants = { roots: [rootAt("/nowhere", { shell: true })] };
    const decide = (command: string) => authorise(grants, { op: "cmd.shell", root: "app", command, cwd: "." });
    expect(decide("echo hello")).toMatchObject({ ok: true });
    expect(decide("mkfs.ext4 disk")).toMatchObject({ ok: false, code: "not_granted" });
    expect(decide("shutdown now")).toMatchObject({ ok: false, code: "not_granted" });
  });
});
