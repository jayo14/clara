import { createHash, createPublicKey, generateKeyPairSync, sign, verify, type KeyObject } from "node:crypto";

/**
 * The wire protocol between Clara and the local bridge on a person's computer (ADR 0011): the
 * operations (operations.ts) and how a device signs its requests.
 */

export const BRIDGE_PROTOCOL_VERSION = 1;

export * from "./operations";

// ---- Request signing -------------------------------------------------------------------------

/** How far a signed request's clock may drift from the server's. */
export const SIGNATURE_MAX_SKEW_MS = 5 * 60_000;

export const SIGNATURE_HEADERS = {
  device: "x-clara-device",
  timestamp: "x-clara-timestamp",
  nonce: "x-clara-nonce",
  signature: "x-clara-signature",
} as const;

export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/** The exact bytes a device signs: method, path with query, time, nonce and a hash of the body. */
export function canonicalRequest(method: string, pathWithQuery: string, timestamp: string, nonce: string, body: string): string {
  return [`clara-bridge-v${BRIDGE_PROTOCOL_VERSION}`, method.toUpperCase(), pathWithQuery, timestamp, nonce, sha256Hex(body)].join("\n");
}

export function generateDeviceKeys(): { publicKey: string; privateKey: string } {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    publicKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  };
}

export function signRequest(privateKeyPem: string, canonical: string): string {
  return sign(null, Buffer.from(canonical), privateKeyPem).toString("base64");
}

/** A device's public key, accepted only if it is a well-formed Ed25519 key. */
export function parsePublicKey(pem: string): KeyObject | null {
  try {
    const key = createPublicKey(pem);
    return key.asymmetricKeyType === "ed25519" ? key : null;
  } catch {
    return null;
  }
}

export function verifySignature(publicKeyPem: string, canonical: string, signatureB64: string): boolean {
  const key = parsePublicKey(publicKeyPem);
  if (!key) return false;
  try {
    return verify(null, Buffer.from(canonical), key, Buffer.from(signatureB64, "base64"));
  } catch {
    return false;
  }
}

export type SignatureCheck =
  | { ok: true; deviceId: string; nonce: string; timestampMs: number }
  | { ok: false; status: 400 | 401; error: string };

/**
 * Checks a signed request's headers and signature against the device's public key. The caller
 * looks the device up by id and must also reject a nonce it has seen before.
 */
export async function checkSignedRequest(
  input: { method: string; pathWithQuery: string; body: string; headers: Headers; nowMs: number },
  publicKeyFor: (deviceId: string) => Promise<string | null>,
): Promise<SignatureCheck> {
  const deviceId = input.headers.get(SIGNATURE_HEADERS.device);
  const timestamp = input.headers.get(SIGNATURE_HEADERS.timestamp);
  const nonce = input.headers.get(SIGNATURE_HEADERS.nonce);
  const signature = input.headers.get(SIGNATURE_HEADERS.signature);
  if (!deviceId || !timestamp || !nonce || !signature) return { ok: false, status: 401, error: "Missing signature headers." };
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(nonce)) return { ok: false, status: 400, error: "Bad nonce." };
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(input.nowMs - ts) > SIGNATURE_MAX_SKEW_MS) {
    return { ok: false, status: 401, error: "Request time is too far from the server's clock." };
  }
  if (!/^dev_[A-Za-z0-9]{8,40}$/.test(deviceId)) return { ok: false, status: 401, error: "Unknown or revoked device." };
  const publicKey = await publicKeyFor(deviceId);
  if (!publicKey) return { ok: false, status: 401, error: "Unknown or revoked device." };
  const canonical = canonicalRequest(input.method, input.pathWithQuery, timestamp, nonce, input.body);
  if (!verifySignature(publicKey, canonical, signature)) return { ok: false, status: 401, error: "Bad signature." };
  return { ok: true, deviceId, nonce, timestampMs: ts };
}
