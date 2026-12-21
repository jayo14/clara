import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../shared/db/client";
import { generateDeviceKeys } from "../shared/bridge/protocol";
import {
  activeDeviceKey,
  BRIDGE_LIMITS,
  claimOperations,
  completeOperation,
  createPairingCode,
  enqueueOperation,
  expireOperation,
  listDevices,
  normaliseCode,
  operationOutcome,
  pairDevice,
  reportGrants,
  revokeDevice,
  useNonce,
} from "../shared/bridge/store";
import { addUser, testDb } from "./helpers/db";

describe("bridge store", { timeout: 20_000 }, () => {
  let db: Db;
  const keys = generateDeviceKeys();
  beforeEach(async () => {
    db = await testDb();
    await addUser(db, "ada");
    await addUser(db, "bob");
  });

  async function paired(owner: string, name = "Laptop"): Promise<string> {
    const c = await createPairingCode(db, owner);
    if (!c.ok) throw new Error(c.reason);
    const p = await pairDevice(db, { code: c.code.toLowerCase().replace("-", " "), publicKey: keys.publicKey, name, platform: "darwin" });
    if (!p.ok) throw new Error(p.reason);
    return p.deviceId;
  }

  const listOp = { op: "fs.list", root: "app", path: "." } as const;

  it("pairs once per code and binds the device to the code's owner", async () => {
    const c = await createPairingCode(db, "ada");
    if (!c.ok) throw new Error();
    expect(normaliseCode(c.code)).toBe(c.code);
    const first = await pairDevice(db, { code: c.code, publicKey: keys.publicKey, name: " Ada's  Mac ", platform: "darwin" });
    expect(first.ok).toBe(true);
    expect((await pairDevice(db, { code: c.code, publicKey: keys.publicKey, name: "x", platform: "linux" })).ok).toBe(false);
    expect((await listDevices(db, "ada")).map((d) => d.name)).toEqual(["Ada's Mac"]);
    expect(await listDevices(db, "bob")).toEqual([]);
  });

  it("refuses expired codes and bad keys", async () => {
    const past = new Date(Date.now() - BRIDGE_LIMITS.pairingTtlMs - 1000);
    const c = await createPairingCode(db, "ada", past);
    if (!c.ok) throw new Error();
    expect((await pairDevice(db, { code: c.code, publicKey: keys.publicKey, name: "x", platform: "x" })).ok).toBe(false);
    const d = await createPairingCode(db, "ada");
    if (!d.ok) throw new Error();
    expect((await pairDevice(db, { code: d.code, publicKey: "-----BEGIN PUBLIC KEY-----\nnope\n-----END PUBLIC KEY-----", name: "x", platform: "x" })).ok).toBe(false);
  });

  it("rejects a replayed nonce", async () => {
    const id = await paired("ada");
    expect(await useNonce(db, id, "nonce-aaaaaaaaaaaaaaaa")).toBe(true);
    expect(await useNonce(db, id, "nonce-aaaaaaaaaaaaaaaa")).toBe(false);
  });

  it("queues, hands out and completes operations for the right device only", async () => {
    const ada = await paired("ada");
    const bob = await paired("bob");
    expect((await enqueueOperation(db, { ownerId: "bob", deviceId: ada, sessionId: "s", callId: "c0", operation: listOp })).ok).toBe(false);
    const q = await enqueueOperation(db, { ownerId: "ada", deviceId: ada, sessionId: "s", callId: "c1", operation: listOp });
    const again = await enqueueOperation(db, { ownerId: "ada", deviceId: ada, sessionId: "s", callId: "c1", operation: listOp });
    if (!q.ok || !again.ok) throw new Error();
    expect(again.id).toBe(q.id);

    expect(await claimOperations(db, bob)).toEqual([]);
    const claimed = await claimOperations(db, ada);
    expect(claimed.map((c) => c.id)).toEqual([q.id]);
    expect(await claimOperations(db, ada)).toEqual([]);

    expect(await completeOperation(db, bob, q.id, { ok: true, data: "forged" })).toBe(false);
    expect(await completeOperation(db, ada, q.id, { ok: true, data: ["a.txt"] })).toBe(true);
    expect(await completeOperation(db, ada, q.id, { ok: true, data: "twice" })).toBe(false);
    expect(await operationOutcome(db, "ada", q.id)).toEqual({ status: "done", result: { ok: true, data: ["a.txt"] } });
    expect(await operationOutcome(db, "bob", q.id)).toEqual({ status: "missing" });
  });

  it("expires unanswered operations and stops a revoked device", async () => {
    const ada = await paired("ada");
    const q = await enqueueOperation(db, { ownerId: "ada", deviceId: ada, sessionId: "s", callId: "c1", operation: listOp });
    if (!q.ok) throw new Error();
    await expireOperation(db, "ada", q.id);
    expect(await claimOperations(db, ada)).toEqual([]);
    expect(await completeOperation(db, ada, q.id, { ok: true, data: 1 })).toBe(false);

    await reportGrants(db, ada, { roots: [{ name: "app", write: true, git: true, gitPush: false, commands: [["npm", "test"]] }] });
    expect((await listDevices(db, "ada"))[0]?.grants.roots[0]?.name).toBe("app");
    expect(await revokeDevice(db, "bob", ada)).toBe(false);
    expect(await revokeDevice(db, "ada", ada)).toBe(true);
    expect(await activeDeviceKey(db, ada)).toBeNull();
    expect((await enqueueOperation(db, { ownerId: "ada", deviceId: ada, sessionId: "s", callId: "c2", operation: listOp })).ok).toBe(false);
    expect(await listDevices(db, "ada")).toEqual([]);
  });
});
