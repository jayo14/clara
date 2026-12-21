import { chmod, mkdir, readFile, writeFile, appendFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { EMPTY_GRANTS, Grants } from "./grants";

/** Where the bridge keeps its key, its server and the person's grants. Only this user can read it. */
export function bridgeHome(env: NodeJS.ProcessEnv = process.env): string {
  return env.CLARA_BRIDGE_HOME ?? join(homedir(), ".clara-bridge");
}

export interface BridgeConfig {
  server: string;
  deviceId: string;
}

const files = (home: string) => ({
  config: join(home, "config.json"),
  key: join(home, "device.key"),
  grants: join(home, "grants.json"),
  audit: join(home, "audit.log"),
});

async function ensureHome(home: string): Promise<void> {
  await mkdir(home, { recursive: true, mode: 0o700 });
  await chmod(home, 0o700).catch(() => undefined);
}

async function writePrivate(path: string, content: string): Promise<void> {
  await writeFile(path, content, { mode: 0o600 });
  await chmod(path, 0o600).catch(() => undefined);
}

/** Only https servers, except on this machine for development. */
export function checkServerUrl(raw: string): string {
  const url = new URL(raw);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) throw new Error("The Clara server must use https.");
  return url.origin;
}

export async function saveIdentity(home: string, config: BridgeConfig, privateKey: string): Promise<void> {
  await ensureHome(home);
  const f = files(home);
  await writePrivate(f.key, privateKey);
  await writePrivate(f.config, `${JSON.stringify(config, null, 2)}\n`);
}

export async function loadIdentity(home: string): Promise<{ config: BridgeConfig; privateKey: string } | null> {
  const f = files(home);
  try {
    const config = JSON.parse(await readFile(f.config, "utf8")) as BridgeConfig;
    const privateKey = await readFile(f.key, "utf8");
    return { config, privateKey };
  } catch {
    return null;
  }
}

/** The grants file, read fresh each time so a revoke applies to the very next operation. */
export async function loadGrants(home: string): Promise<Grants> {
  try {
    return Grants.parse(JSON.parse(await readFile(files(home).grants, "utf8")));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return EMPTY_GRANTS;
    throw new Error(`Couldn't read ${files(home).grants}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export async function saveGrants(home: string, grants: Grants): Promise<void> {
  await ensureHome(home);
  await writePrivate(files(home).grants, `${JSON.stringify(Grants.parse(grants), null, 2)}\n`);
}

/** A local record of every operation the bridge was asked to run, and what happened. */
export async function audit(home: string, entry: Record<string, unknown>): Promise<void> {
  await ensureHome(home);
  await appendFile(files(home).audit, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`, { mode: 0o600 });
}
