import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, keyRingFromEnv, secretAad } from "../shared/crypto";
import { testRing } from "./helpers/db";

describe("secret encryption", () => {
  it("round-trips and never stores plaintext", () => {
    const ring = testRing();
    const sealed = encryptSecret("sk-ant-secret-value-1234", secretAad("u1", "anthropic"), ring);
    expect(sealed.ciphertext).not.toContain("secret");
    expect(decryptSecret(sealed, secretAad("u1", "anthropic"), ring)).toBe("sk-ant-secret-value-1234");
  });

  it("uses a fresh IV every time", () => {
    const ring = testRing();
    const a = encryptSecret("same", "aad", ring);
    const b = encryptSecret("same", "aad", ring);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  it("refuses to decrypt for another user or provider (AAD binding)", () => {
    const ring = testRing();
    const sealed = encryptSecret("k", secretAad("u1", "openai"), ring);
    expect(() => decryptSecret(sealed, secretAad("u2", "openai"), ring)).toThrow();
    expect(() => decryptSecret(sealed, secretAad("u1", "anthropic"), ring)).toThrow();
  });

  it("detects tampering", () => {
    const ring = testRing();
    const sealed = encryptSecret("k", "aad", ring);
    const tampered = { ...sealed, ciphertext: Buffer.from("x").toString("base64") };
    expect(() => decryptSecret(tampered, "aad", ring)).toThrow();
  });

  it("decrypts with a previous key after rotation", () => {
    const old = testRing(1);
    const sealed = encryptSecret("k", "aad", old);
    const rotated = { current: { version: 2, key: randomBytes(32) }, previous: [old.current] };
    expect(decryptSecret(sealed, "aad", rotated)).toBe("k");
    expect(encryptSecret("k", "aad", rotated).keyVersion).toBe(2);
  });
});

describe("keyRingFromEnv", () => {
  const b64 = randomBytes(32).toString("base64");

  it("reads current and previous keys", () => {
    const ring = keyRingFromEnv({
      CLARA_KEY_ENCRYPTION_KEY: b64,
      CLARA_KEY_ENCRYPTION_KEY_VERSION: "3",
      CLARA_KEY_ENCRYPTION_KEY_PREVIOUS: `2:${b64}`,
    });
    expect(ring.current.version).toBe(3);
    expect(ring.previous[0]?.version).toBe(2);
  });

  it("explains a missing or malformed key", () => {
    expect(() => keyRingFromEnv({})).toThrow(/CLARA_KEY_ENCRYPTION_KEY is not set/);
    expect(() => keyRingFromEnv({ CLARA_KEY_ENCRYPTION_KEY: "short" })).toThrow(/32 bytes/);
  });
});
