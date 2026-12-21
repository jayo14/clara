import { beforeEach, describe, expect, it } from "vitest";
import { type BridgeRouteDeps, handleGrants, handlePair, handlePoll, handleResult } from "../agent/lib/bridge-routes";
import { canonicalRequest, generateDeviceKeys, SIGNATURE_HEADERS, signRequest } from "../shared/bridge/protocol";
import * as store from "../shared/bridge/store";
import type { Db } from "../shared/db/client";
import { addUser, testDb } from "./helpers/db";

const BASE = "https://clara.test";
let nonceSeq = 0;

function signed(privateKey: string, deviceId: string, method: string, path: string, body = "", nonce?: string): Request {
  const ts = String(Date.now());
  const n = nonce ?? `nonce${String(++nonceSeq).padStart(16, "0")}`;
  return new Request(`${BASE}${path}`, {
    method,
    body: method === "GET" ? undefined : body,
    headers: {
      [SIGNATURE_HEADERS.device]: deviceId,
      [SIGNATURE_HEADERS.timestamp]: ts,
      [SIGNATURE_HEADERS.nonce]: n,
      [SIGNATURE_HEADERS.signature]: signRequest(privateKey, canonicalRequest(method, path, ts, n, body)),
    },
  });
}

describe("bridge routes", { timeout: 20_000 }, () => {
  let db: Db;
  let deps: BridgeRouteDeps;
  const resumed: string[] = [];
  const keys = generateDeviceKeys();
  const intruder = generateDeviceKeys();

  beforeEach(async () => {
    db = await testDb();
    await addUser(db, "ada");
    resumed.length = 0;
    deps = {
      pair: (i) => store.pairDevice(db, i),
      deviceKey: (id) => store.activeDeviceKey(db, id),
      useNonce: (id, n) => store.useNonce(db, id, n),
      claim: (id) => store.claimOperations(db, id),
      complete: (id, op, r) => store.completeOperation(db, id, op, r),
      reportGrants: (id, g) => store.reportGrants(db, id, g),
      touch: (id) => store.touchDevice(db, id),
      resume: async (op) => void resumed.push(op),
      now: () => Date.now(),
      sleep: async () => undefined,
    };
  });

  async function pairAda(): Promise<string> {
    const c = await store.createPairingCode(db, "ada");
    if (!c.ok) throw new Error();
    const res = await handlePair(new Request(`${BASE}/eve/v1/bridge/pair`, { method: "POST", body: JSON.stringify({ code: c.code, publicKey: keys.publicKey, name: "Mac", platform: "darwin" }) }), deps);
    expect(res.status).toBe(201);
    return ((await res.json()) as { deviceId: string }).deviceId;
  }

  it("pairs, hands out work and accepts the device's result", async () => {
    const device = await pairAda();
    const q = await store.enqueueOperation(db, { ownerId: "ada", deviceId: device, sessionId: "s", callId: "c", operation: { op: "git.status", root: "app" } });
    if (!q.ok) throw new Error();

    const poll = await handlePoll(signed(keys.privateKey, device, "GET", "/eve/v1/bridge/operations?wait=0"), deps);
    expect(poll.status).toBe(200);
    const { operations } = (await poll.json()) as { operations: { id: string }[] };
    expect(operations.map((o) => o.id)).toEqual([q.id]);

    const path = `/eve/v1/bridge/operations/${q.id}/result`;
    const done = await handleResult(signed(keys.privateKey, device, "POST", path, JSON.stringify({ ok: true, data: { branch: "main" } })), q.id, deps);
    expect(done.status).toBe(200);
    expect(resumed).toEqual([q.id]);
    expect(await store.operationOutcome(db, "ada", q.id)).toMatchObject({ status: "done" });
  });

  it("rejects unsigned, forged and replayed requests", async () => {
    const device = await pairAda();
    expect((await handlePoll(new Request(`${BASE}/eve/v1/bridge/operations`), deps)).status).toBe(401);
    expect((await handlePoll(signed(intruder.privateKey, device, "GET", "/eve/v1/bridge/operations"), deps)).status).toBe(401);
    const first = signed(keys.privateKey, device, "GET", "/eve/v1/bridge/operations", "", "replayreplayreplay1");
    const replay = signed(keys.privateKey, device, "GET", "/eve/v1/bridge/operations", "", "replayreplayreplay1");
    expect((await handlePoll(first, deps)).status).toBe(200);
    expect((await handlePoll(replay, deps)).status).toBe(401);
  });

  it("refuses a bad pairing code and a result for someone else's operation", async () => {
    const bad = await handlePair(new Request(`${BASE}/eve/v1/bridge/pair`, { method: "POST", body: JSON.stringify({ code: "AAAA-BBBB", publicKey: keys.publicKey }) }), deps);
    expect(bad.status).toBe(400);
    const device = await pairAda();
    const path = "/eve/v1/bridge/operations/op_nope/result";
    const r = await handleResult(signed(keys.privateKey, device, "POST", path, JSON.stringify({ ok: true, data: 1 })), "op_nope", deps);
    expect(r.status).toBe(404);
    expect(resumed).toEqual([]);
  });

  it("stores the grants a device reports", async () => {
    const device = await pairAda();
    const body = JSON.stringify({ roots: [{ name: "app", write: true, git: true, gitPush: false, commands: [["npm", "test"]] }] });
    expect((await handleGrants(signed(keys.privateKey, device, "PUT", "/eve/v1/bridge/grants", body), deps)).status).toBe(200);
    expect((await store.listDevices(db, "ada"))[0]?.grants.roots[0]?.commands).toEqual([["npm", "test"]]);
    const bad = JSON.stringify({ roots: [{ name: "/etc", write: true }] });
    expect((await handleGrants(signed(keys.privateKey, device, "PUT", "/eve/v1/bridge/grants", bad), deps)).status).toBe(400);
  });
});
