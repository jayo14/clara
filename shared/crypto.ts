import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * AES-256-GCM envelope for user secrets (BYOK keys).
 *
 * Keys come from env as base64-encoded 32-byte values:
 *   CLARA_KEY_ENCRYPTION_KEY           current key (required)
 *   CLARA_KEY_ENCRYPTION_KEY_VERSION   its version number (default 1)
 *   CLARA_KEY_ENCRYPTION_KEY_PREVIOUS  optional "<version>:<base64>" kept for decrypting during rotation
 */

export interface EncryptedSecret {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
}

export interface KeyRing {
  current: { version: number; key: Buffer };
  previous: { version: number; key: Buffer }[];
}

function parseKey(base64: string, label: string): Buffer {
  const key = Buffer.from(base64.trim(), "base64");
  if (key.length !== 32) throw new Error(`${label} must be 32 bytes, base64-encoded (got ${key.length} bytes).`);
  return key;
}

export function keyRingFromEnv(env: NodeJS.ProcessEnv = process.env): KeyRing {
  const raw = env.CLARA_KEY_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error(
      "CLARA_KEY_ENCRYPTION_KEY is not set. Generate one with: node -e \"console.log(require('crypto').randomBytes(32).toString('base64'))\"",
    );
  }
  const version = Number(env.CLARA_KEY_ENCRYPTION_KEY_VERSION ?? "1");
  if (!Number.isInteger(version) || version < 1) throw new Error("CLARA_KEY_ENCRYPTION_KEY_VERSION must be a positive integer.");
  const previous = (env.CLARA_KEY_ENCRYPTION_KEY_PREVIOUS ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [v, b64] = entry.split(":");
      const pv = Number(v);
      if (!Number.isInteger(pv) || !b64) throw new Error("CLARA_KEY_ENCRYPTION_KEY_PREVIOUS entries look like '<version>:<base64>'.");
      return { version: pv, key: parseKey(b64, "CLARA_KEY_ENCRYPTION_KEY_PREVIOUS") };
    });
  return { current: { version, key: parseKey(raw, "CLARA_KEY_ENCRYPTION_KEY") }, previous };
}

/** `aad` binds the ciphertext to its owner and provider, so a row copied to another user won't decrypt. */
export function encryptSecret(plaintext: string, aad: string, ring: KeyRing): EncryptedSecret {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", ring.current.key, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    keyVersion: ring.current.version,
  };
}

export function decryptSecret(secret: EncryptedSecret, aad: string, ring: KeyRing): string {
  const entry = [ring.current, ...ring.previous].find((k) => k.version === secret.keyVersion);
  if (!entry) throw new Error(`No encryption key with version ${secret.keyVersion} is configured.`);
  const decipher = createDecipheriv("aes-256-gcm", entry.key, Buffer.from(secret.iv, "base64"));
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(Buffer.from(secret.authTag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(secret.ciphertext, "base64")), decipher.final()]).toString("utf8");
}

export function secretAad(userId: string, provider: string): string {
  return `clara:provider-key:v1:${userId}:${provider}`;
}
