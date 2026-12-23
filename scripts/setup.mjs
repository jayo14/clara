#!/usr/bin/env node
/**
 * Gets a machine ready to run Clara: secrets, a database, web search and a model. Safe to run again:
 * it only adds what is missing and never changes a setting you made.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { addMissing, readEnv } from "./env-file.mjs";

const root = join(import.meta.dirname, "..");
const file = join(root, ".env.local");
const say = (text) => console.log(text);
const secret = (bytes = 32) => randomBytes(bytes).toString("base64");
const run = (command, args, env = process.env) => spawnSync(command, args, { cwd: root, stdio: "inherit", env }).status === 0;
const quiet = (command, args) => spawnSync(command, args, { cwd: root, stdio: "ignore" }).status === 0;

/** Whether a service that just started is up within half a minute. */
async function answers(url) {
  for (let tries = 0; tries < 30; tries++) {
    if (await fetch(url, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false)) return true;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return false;
}

function stop(text) {
  console.error(`\n${text}`);
  process.exit(1);
}

if (Number(process.versions.node.split(".")[0]) < 24) stop(`Clara needs Node.js 24 or newer. This is ${process.versions.node}.`);
if (!existsSync(join(root, "node_modules"))) stop("Run npm install first.");

let text = existsSync(file) ? readFileSync(file, "utf8") : "";
const save = (wanted) => {
  const next = addMissing(text, wanted);
  text = next.text;
  // Only you can read it: it holds the key that unlocks saved provider keys.
  writeFileSync(file, text, { mode: 0o600 });
  return next.added;
};

const added = save({
  BETTER_AUTH_SECRET: secret(),
  BETTER_AUTH_URL: "http://localhost:3000",
  CLARA_KEY_ENCRYPTION_KEY: secret(),
  // No Vercel credential on your own machine, so say "add a key" instead of failing later.
  ...(process.env.AI_GATEWAY_API_KEY || readEnv(text).AI_GATEWAY_API_KEY ? {} : { CLARA_PLATFORM_KEY_FALLBACK: "false" }),
});
say(added.length > 0 ? `✓ Settings: added ${added.join(", ")} to .env.local` : "✓ Settings: .env.local is complete");

const docker = quiet("docker", ["info"]);
const startDocker = (() => {
  const installed = !spawnSync("docker", ["--version"], { stdio: "ignore" }).error;
  if (process.platform === "linux") {
    return installed ? "Docker is installed but not answering. Start it (sudo systemctl start docker), and if your account can't use it yet: sudo usermod -aG docker $USER, then sign in again" : "Install Docker (https://docs.docker.com/engine/install)";
  }
  return installed ? "Open Docker Desktop and wait until it says it's running" : "Install Docker Desktop (https://docs.docker.com/get-started/get-docker) and open it";
})();
let env = readEnv(text);
if (!env.DATABASE_URL || env.CLARA_POSTGRES_PASSWORD) {
  if (!docker) {
    stop(`Clara needs a database. ${startDocker}, then run this again. Or put the address of a Postgres database in .env.local as DATABASE_URL (Neon has a free plan).`);
  }
  const password = env.CLARA_POSTGRES_PASSWORD || randomBytes(18).toString("hex");
  save({
    CLARA_POSTGRES_PASSWORD: password,
    CLARA_SEARXNG_SECRET: randomBytes(24).toString("hex"),
    DATABASE_URL: `postgres://clara:${password}@localhost:${env.CLARA_POSTGRES_PORT || 54329}/clara`,
  });
  env = readEnv(text);
  if (!run("docker", ["compose", "--env-file", ".env.local", "up", "-d", "--wait", "postgres"])) stop("The database didn't start. The lines above say why.");
  say("✓ Database: running in Docker");
  if (!env.CLARA_SEARCH_URL && env.CLARA_SEARCH !== "off") {
    const address = `http://localhost:${env.CLARA_SEARXNG_PORT || 54330}`;
    if (run("docker", ["compose", "--env-file", ".env.local", "up", "-d", "searxng"]) && (await answers(`${address}/healthz`))) {
      save({ CLARA_SEARCH_URL: address });
      say("✓ Web search: your own SearXNG, running in Docker");
    } else {
      say("• Web search: SearXNG didn't start, so Clara uses Tavily's free search");
    }
  }
}

env = readEnv(text);
if (!run(process.execPath, [join(root, "node_modules/drizzle-kit/bin.cjs"), "migrate"], { ...process.env, ...env })) {
  stop("Couldn't prepare the database. Check DATABASE_URL in .env.local.");
}
say("✓ Database: tables are up to date");

if (env.CLARA_LOCAL_MODEL) say(`✓ Model: ${env.CLARA_LOCAL_MODEL}, on this machine`);
else {
  const models = await fetch("http://localhost:11434/api/tags", { signal: AbortSignal.timeout(1500) })
    .then((r) => r.json())
    .then((b) => (b.models ?? []).map((m) => m.name))
    .catch(() => null);
  if (models?.length) {
    say(`• Model: Ollama is running here with ${models.slice(0, 5).join(", ")}. To use one, add these to .env.local:
    CLARA_LOCAL_MODEL_URL=http://localhost:11434/v1
    CLARA_LOCAL_MODEL=${models[0]}`);
  } else {
    say("• Model: get a free Gemini key at https://aistudio.google.com/apikey and paste it in Settings → API keys once Clara is running.");
  }
}
if (!docker) say(`• Sandbox: Docker isn't running, so Clara can't run commands, use her browser or build files. ${startDocker} before you start Clara.`);
say("\nReady. Start Clara with: npm run clara");
