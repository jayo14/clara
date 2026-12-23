import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { main } from "../apps/bridge/src/cli";
import { pair, serve } from "../apps/bridge/src/client";
import { loadGrants } from "../apps/bridge/src/config";
import { type BridgeRouteDeps, handleGrants, handlePair, handlePoll, handleResult } from "../agent/lib/bridge-routes";
import * as store from "../shared/bridge/store";
import type { Db } from "../shared/db/client";
import { addUser, testDb } from "./helpers/db";

describe("bridge app against Clara's routes", { timeout: 30_000 }, () => {
  let db: Db;
  let server: Server;
  let origin: string;
  const home = mkdtempSync(join(tmpdir(), "bridge-home-"));
  const project = mkdtempSync(join(tmpdir(), "bridge-project-"));
  writeFileSync(join(project, "notes.md"), "# Notes\n");

  beforeAll(async () => {
    db = await testDb();
    await addUser(db, "ada");
    const deps: BridgeRouteDeps = {
      pair: (i) => store.pairDevice(db, i),
      deviceKey: (id) => store.activeDeviceKey(db, id),
      useNonce: (id, n) => store.useNonce(db, id, n),
      claim: (id) => store.claimOperations(db, id),
      complete: (id, op, r) => store.completeOperation(db, id, op, r),
      reportGrants: (id, g) => store.reportGrants(db, id, g),
      touch: (id) => store.touchDevice(db, id),
      resume: async () => undefined,
      now: () => Date.now(),
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    };
    server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const request = new Request(`${origin}${req.url}`, {
        method: req.method,
        headers: req.headers as Record<string, string>,
        body: req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.concat(chunks),
      });
      const path = new URL(request.url).pathname;
      const m = /^\/eve\/v1\/bridge\/operations\/([^/]+)\/result$/.exec(path);
      const response =
        path === "/eve/v1/bridge/pair" ? await handlePair(request, deps)
        : path === "/eve/v1/bridge/operations" ? await handlePoll(request, deps)
        : path === "/eve/v1/bridge/grants" ? await handleGrants(request, deps)
        : m ? await handleResult(request, m[1]!, deps)
        : new Response("not found", { status: 404 });
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it("pairs, reports grants, and runs a queued operation within them", async () => {
    const code = await store.createPairingCode(db, "ada");
    if (!code.ok) throw new Error();
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const deviceId = await pair(home, origin, code.code, "Test Mac");
    expect(await main(["grant", "notes", project], home)).toBe(0);
    expect((await loadGrants(home)).roots[0]).toMatchObject({ name: "notes", write: false, git: false });

    const read = await store.enqueueOperation(db, { ownerId: "ada", deviceId, sessionId: "s", callId: "c1", operation: { op: "fs.read", root: "notes", path: "notes.md", maxBytes: 1000 } });
    const write = await store.enqueueOperation(db, { ownerId: "ada", deviceId, sessionId: "s", callId: "c2", operation: { op: "fs.write", root: "notes", path: "x.md", content: "x" } });
    if (!read.ok || !write.ok) throw new Error();
    await serve(home, { once: true, log: () => undefined });

    expect(await store.operationOutcome(db, "ada", read.id)).toMatchObject({ status: "done", result: { ok: true, data: { content: "# Notes\n" } } });
    expect(await store.operationOutcome(db, "ada", write.id)).toMatchObject({ status: "done", result: { ok: false, code: "not_granted" } });
    const [device] = await store.listDevices(db, "ada");
    expect(device?.grants.roots.map((r) => r.name)).toEqual(["notes"]);
    expect(JSON.stringify(device?.grants)).not.toContain(project);
  });

  it("stops working once the device is revoked", async () => {
    const [device] = await store.listDevices(db, "ada");
    await store.revokeDevice(db, "ada", device!.id);
    await expect(serve(home, { once: true, log: () => undefined })).rejects.toThrow(/Pair it again/);
  });

  it("allows apps one at a time, and risky ones only on purpose", async () => {
    await main(["screen", "allow", "Google", "Chrome"], home);
    await expect(main(["screen", "allow", "Terminal"], home)).rejects.toThrow(/--anyway/);
    expect((await loadGrants(home)).screen).toEqual({ apps: ["Google Chrome"] });
    await main(["screen", "off"], home);
    expect((await loadGrants(home)).screen).toBeUndefined();
  });

  it("refuses to share the whole disk", async () => {
    await expect(main(["grant", "all", "/"], home)).rejects.toThrow(/project folder/);
  });
});
