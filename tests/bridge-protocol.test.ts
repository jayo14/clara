import { describe, expect, it } from "vitest";
import {
  BridgeOperation,
  canonicalRequest,
  checkSignedRequest,
  generateDeviceKeys,
  parsePublicKey,
  SIGNATURE_HEADERS,
  signRequest,
} from "../shared/bridge/protocol";

function signedHeaders(privateKey: string, deviceId: string, method: string, path: string, body: string, ts: number, nonce = "n".repeat(20)) {
  const h = new Headers();
  h.set(SIGNATURE_HEADERS.device, deviceId);
  h.set(SIGNATURE_HEADERS.timestamp, String(ts));
  h.set(SIGNATURE_HEADERS.nonce, nonce);
  h.set(SIGNATURE_HEADERS.signature, signRequest(privateKey, canonicalRequest(method, path, String(ts), nonce, body)));
  return h;
}

describe("bridge request signing", () => {
  const keys = generateDeviceKeys();
  const other = generateDeviceKeys();
  const device = "dev_abcdefgh12345678";
  const lookup = async (id: string) => (id === device ? keys.publicKey : null);
  const now = 1_800_000_000_000;

  it("accepts a correctly signed request", async () => {
    const headers = signedHeaders(keys.privateKey, device, "POST", "/eve/v1/bridge/operations/op_1/result", '{"ok":true}', now);
    const r = await checkSignedRequest({ method: "POST", pathWithQuery: "/eve/v1/bridge/operations/op_1/result", body: '{"ok":true}', headers, nowMs: now }, lookup);
    expect(r).toMatchObject({ ok: true, deviceId: device });
  });

  it("rejects a changed body, path, method, key or stale clock", async () => {
    const path = "/eve/v1/bridge/operations";
    const headers = signedHeaders(keys.privateKey, device, "GET", path, "", now);
    const check = (over: Partial<{ method: string; pathWithQuery: string; body: string; nowMs: number }>, h = headers) =>
      checkSignedRequest({ method: "GET", pathWithQuery: path, body: "", headers: h, nowMs: now, ...over }, lookup);
    expect((await check({ body: "x" })).ok).toBe(false);
    expect((await check({ pathWithQuery: `${path}?wait=1` })).ok).toBe(false);
    expect((await check({ method: "POST" })).ok).toBe(false);
    expect((await check({ nowMs: now + 6 * 60_000 })).ok).toBe(false);
    expect((await check({}, signedHeaders(other.privateKey, device, "GET", path, "", now))).ok).toBe(false);
    expect((await check({}, signedHeaders(keys.privateKey, "dev_unknownunknown1", "GET", path, "", now))).ok).toBe(false);
    const missing = new Headers(headers);
    missing.delete(SIGNATURE_HEADERS.signature);
    expect(await check({}, missing)).toMatchObject({ ok: false, status: 401 });
  });

  it("only accepts Ed25519 public keys", () => {
    expect(parsePublicKey(keys.publicKey)).not.toBeNull();
    expect(parsePublicKey("not a key")).toBeNull();
  });
});

describe("bridge operations", () => {
  it("names folders by label and applies defaults", () => {
    expect(BridgeOperation.parse({ op: "fs.list", root: "app" })).toEqual({ op: "fs.list", root: "app", path: "." });
    expect(BridgeOperation.safeParse({ op: "fs.list", root: "/etc" }).success).toBe(false);
    expect(BridgeOperation.safeParse({ op: "cmd.run", root: "app", argv: [] }).success).toBe(false);
    expect(BridgeOperation.safeParse({ op: "shell", root: "app", command: "rm -rf ~" }).success).toBe(false);
  });
});
