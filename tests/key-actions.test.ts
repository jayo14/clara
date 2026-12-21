import { describe, expect, it } from "vitest";
import { choosePreferredProvider, keySettings, removeProviderKey, saveProviderKey } from "../shared/key-actions";
import { KeyStore } from "../shared/keys";
import { addUser, testDb, testRing } from "./helpers/db";

const ANTHROPIC = `sk-ant-${"a".repeat(40)}`;
const OPENAI = `sk-${"b".repeat(40)}`;
const ok = async () => ({ ok: true as const });

async function setup() {
  const db = await testDb();
  await addUser(db, "u1");
  return new KeyStore(db, testRing());
}

describe("key settings actions", () => {
  it("saves a verified key, makes it the default and never returns it", async () => {
    const store = await setup();
    const result = await saveProviderKey(store, "u1", { provider: "anthropic", key: `  ${ANTHROPIC}\n` }, ok);
    expect(result.ok).toBe(true);
    const settings = await keySettings(store, "u1");
    expect(settings.active).toBe("anthropic");
    expect(settings.keys).toHaveLength(1);
    expect(JSON.stringify(settings)).not.toContain(ANTHROPIC);
    expect(settings.keys[0]?.last4).toBe("aaaa");
  });

  it("rejects bad input, bad formats and keys the provider refuses, without saving", async () => {
    const store = await setup();
    expect((await saveProviderKey(store, "u1", { provider: "nope", key: "x" }, ok)).ok).toBe(false);
    expect((await saveProviderKey(store, "u1", { provider: "anthropic", key: "sk-short" }, ok)).ok).toBe(false);
    const refused = await saveProviderKey(store, "u1", { provider: "openai", key: OPENAI }, async () => ({
      ok: false,
      reason: "invalid",
      message: "OpenAI rejected this key.",
    }));
    expect(refused).toEqual({ ok: false, message: "OpenAI rejected this key." });
    expect((await keySettings(store, "u1")).keys).toHaveLength(0);
  });

  it("switches and removes providers", async () => {
    const store = await setup();
    await saveProviderKey(store, "u1", { provider: "anthropic", key: ANTHROPIC }, ok);
    await saveProviderKey(store, "u1", { provider: "openai", key: OPENAI }, ok);
    expect((await keySettings(store, "u1")).active).toBe("anthropic");
    expect((await choosePreferredProvider(store, "u1", "openai")).ok).toBe(true);
    expect((await keySettings(store, "u1")).active).toBe("openai");
    expect((await choosePreferredProvider(store, "u1", "gateway")).ok).toBe(false);
    await removeProviderKey(store, "u1", "openai");
    expect((await keySettings(store, "u1")).active).toBe("anthropic");
  });
});
