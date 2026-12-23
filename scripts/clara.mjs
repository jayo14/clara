#!/usr/bin/env node
/**
 * Runs all of Clara on this machine: the web app with the agent beside it, schedules included.
 * `npm run clara` builds first when something changed; `npm run clara -- --dev` reloads as you edit
 * (scheduled work doesn't fire there).
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readEnv } from "./env-file.mjs";

const root = join(import.meta.dirname, "..");
const args = new Set(process.argv.slice(2));
const envFile = join(root, ".env.local");
if (!existsSync(envFile)) {
  console.error("Run npm run setup first.");
  process.exit(1);
}

const env = { ...readEnv(readFileSync(envFile, "utf8")), ...process.env, CLARA_EMBED_AGENT: "1" };
const url = new URL(env.BETTER_AUTH_URL || "http://localhost:3000");
const port = env.PORT || url.port || "3000";
// Other people on your network can't reach Clara unless you ask for it.
const host = env.CLARA_HOST || "127.0.0.1";
const bin = (path) => join(root, "node_modules", path);
const next = bin("next/dist/bin/next");
const eve = bin("eve/bin/eve.js");

function start(command) {
  const child = spawn(process.execPath, command, { cwd: root, env, stdio: "inherit" });
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
  child.on("exit", (code) => process.exit(code ?? 0));
}

/** Changes whenever the code, dependencies or settings a build reads change. */
function fingerprint() {
  const hash = createHash("sha256");
  const visit = (path) => {
    const info = statSync(path, { throwIfNoEntry: false });
    if (!info) return;
    if (info.isDirectory()) {
      for (const name of readdirSync(path).sort()) if (!name.startsWith(".") && name !== "node_modules" && name !== "dist") visit(join(path, name));
    } else hash.update(`${path}:${info.size}:${info.mtimeMs}\n`);
  };
  for (const part of ["agent", "shared", "apps/web", "package-lock.json", ".env.local"]) visit(join(root, part));
  return hash.digest("hex");
}

if (args.has("--dev")) {
  start([next, "dev", "apps/web", "-p", port, "-H", host]);
} else {
  const stamp = join(root, ".eve", "clara-build");
  const now = fingerprint();
  const built = existsSync(stamp) && readFileSync(stamp, "utf8") === now && existsSync(join(root, ".output")) && existsSync(join(root, "apps/web/.next/BUILD_ID"));
  if (!built || args.has("--build")) {
    console.log("Building Clara. This takes a minute or two after a change.");
    for (const step of [[eve, "build"], [next, "build", "apps/web"]]) {
      const { status } = spawnSync(process.execPath, step, { cwd: root, env, stdio: "inherit" });
      if (status !== 0) process.exit(status ?? 1);
    }
    writeFileSync(stamp, fingerprint());
  }
  console.log(`\nClara: ${url.origin}\n`);
  start([next, "start", "apps/web", "-p", port, "-H", host]);
}
