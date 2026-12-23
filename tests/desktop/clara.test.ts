import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript
import { readEnv } from "../../scripts/env-file.mjs";
import { createPairingCode, enqueueOperation, listDevices, newOperationId, operationOutcome } from "../../shared/bridge/store";
import { getDb } from "../../shared/db/client";
import { user } from "../../shared/db/schema";
import type { BridgeOperation } from "../../shared/bridge/protocol";

/**
 * Starts Clara the way a person does, then pairs this computer and works in a folder on it. Needs
 * `npm run setup` and a free port 3000. Only with CLARA_RUN_TEST=1, as checks.yml does on each system.
 */

const root = join(import.meta.dirname, "../..");
const address = "http://localhost:3000";
const cli = join(root, "apps/bridge/dist/clara-bridge.mjs");
const started: ChildProcess[] = [];

const up = (path: string) => fetch(address + path, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false);

async function until<T>(what: string, ms: number, look: () => Promise<T | false | undefined | null>): Promise<T> {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 1000))) {
    const found = await look();
    if (found) return found;
  }
  throw new Error(`Gave up waiting for ${what}.`);
}

describe.runIf(process.env.CLARA_RUN_TEST === "1")("Clara on this computer", { timeout: 600_000 }, () => {
  afterAll(() => {
    for (const child of started) {
      if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"]);
      else child.kill("SIGTERM");
    }
  });

  it("starts, pairs with this computer, works in a folder and stops", async () => {
    Object.assign(process.env, { ...readEnv(readFileSync(join(root, ".env.local"), "utf8")), ...process.env });
    // What vitest sets for itself would make Next.js and eve run as if they were under test too.
    const own = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(NODE_ENV|VITEST.*|TEST|DEV|PROD|MODE|SSR|BASE_URL)$/.test(k)));
    const clara = spawn(process.execPath, ["scripts/clara.mjs"], { cwd: root, stdio: "inherit", env: own });
    started.push(clara);
    await until("the web app", 420_000, () => up("/sign-in"));
    await until("the agent", 60_000, () => up("/eve/v1/health"));

    const email = `person-${Date.now()}@example.com`;
    const signedUp = await fetch(`${address}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: address },
      body: JSON.stringify({ email, password: "a long test password 4 u", name: "Test" }),
    });
    expect([signedUp.status, signedUp.ok ? "" : await signedUp.text()]).toEqual([200, ""]);

    const db = await getDb();
    const [person] = await db.select().from(user).where(eq(user.email, email));
    const pairing = await createPairingCode(db, person!.id);
    if (!pairing.ok) throw new Error(pairing.reason);

    const env = { ...process.env, CLARA_BRIDGE_HOME: mkdtempSync(join(tmpdir(), "bridge-home-")) };
    const folder = realpathSync.native(mkdtempSync(join(tmpdir(), "clara-work-")));
    mkdirSync(join(folder, "invoices"));
    writeFileSync(join(folder, "march.txt"), "paid");
    const bridge = (...args: string[]) => {
      const r = spawnSync(process.execPath, [cli, ...args], { env, encoding: "utf8" });
      expect([args[0], r.status, r.stderr]).toEqual([args[0], 0, ""]);
      return r.stdout;
    };
    bridge("pair", address, pairing.code);
    bridge("grant", "desk", folder, "--write", "--shell");
    bridge("allow", "desk", "--", "npm", "--version");
    expect(bridge("status")).toContain("desk");
    started.push(spawn(process.execPath, [cli, "start"], { env, stdio: "inherit" }));

    const device = await until("the bridge", 60_000, async () => (await listDevices(db, person!.id)).find((d) => d.grants.roots.length > 0));
    const run = async (operation: BridgeOperation) => {
      const id = newOperationId();
      const queued = await enqueueOperation(db, { id, ownerId: person!.id, deviceId: device.id, sessionId: "test", callId: id, operation });
      expect(queued).toMatchObject({ ok: true });
      return until(operation.op, 90_000, async () => {
        const outcome = await operationOutcome(db, person!.id, id);
        return outcome.status === "done" ? outcome.result : null;
      });
    };
    expect(await run({ op: "cmd.run", root: "desk", argv: ["npm", "--version"], cwd: "." })).toMatchObject({ ok: true, data: { exitCode: 0 } });
    expect(await run({ op: "cmd.shell", root: "desk", command: "mv march.txt invoices", cwd: "." })).toMatchObject({ ok: true, data: { exitCode: 0 } });
    expect(await run({ op: "fs.read", root: "desk", path: "invoices/march.txt", maxBytes: 100 })).toMatchObject({ ok: true, data: { content: "paid" } });

    // Windows has no signal to send another process, so there it is only stopped with Ctrl+C or by closing the window.
    if (process.platform === "win32") return;
    clara.kill("SIGTERM");
    await until("Clara to stop", 20_000, async () => clara.exitCode !== null && !(await up("/eve/v1/health")));
  });
});
