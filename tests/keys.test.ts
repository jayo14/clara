import { beforeEach, describe, expect, it } from "vitest";
import { providerKey } from "../shared/db/schema";
import { chooseProvider, KeyStore } from "../shared/keys";
import { addUser, testDb, testRing } from "./helpers/db";
import type { Db } from "../shared/db/client";

const ANTHROPIC = "sk-ant-api03-aaaaaaaaaaaaaaaaaaaaaaaa1234";
const OPENAI = "sk-proj-bbbbbbbbbbbbbbbbbbbbbbbbb9876";

describe("KeyStore", () => {
  let db: Db;
  let store: KeyStore;

  beforeEach(async () => {
    db = await testDb();
    store = new KeyStore(db, testRing());
    await addUser(db, "alice");
    await addUser(db, "bob");
  });

  it("stores only ciphertext and returns metadata", async () => {
    const info = await store.save("alice", "anthropic", ANTHROPIC);
    expect(info).toMatchObject({ provider: "anthropic", last4: "1234" });
    const rows = await db.select().from(providerKey);
    expect(JSON.stringify(rows)).not.toContain(ANTHROPIC);
  });

  it("reveals the key only for its owner", async () => {
    await store.save("alice", "anthropic", ANTHROPIC);
    expect(await store.reveal("alice", "anthropic")).toBe(ANTHROPIC);
    expect(await store.reveal("bob", "anthropic")).toBeNull();
  });

  it("replaces a key on re-save and removes it", async () => {
    await store.save("alice", "openai", OPENAI);
    await store.save("alice", "openai", "sk-proj-cccccccccccccccccccccccc5555");
    expect((await store.list("alice")).map((k) => k.last4)).toEqual(["5555"]);
    await store.remove("alice", "openai");
    expect(await store.list("alice")).toEqual([]);
  });

  it("rejects malformed keys before storing", async () => {
    await expect(store.save("alice", "anthropic", "not-a-key")).rejects.toThrow(/Anthropic/);
    expect(await store.list("alice")).toEqual([]);
  });

  it("picks the preferred provider, falling back by priority", async () => {
    await store.save("alice", "anthropic", ANTHROPIC);
    await store.save("alice", "openai", OPENAI);
    expect(await store.activeProvider("alice")).toBe("anthropic");
    await store.setPreferredProvider("alice", "openai");
    expect(await store.activeProvider("alice")).toBe("openai");
    await store.remove("alice", "openai");
    expect(await store.getPreferredProvider("alice")).toBeNull();
    expect(await store.activeProvider("alice")).toBe("anthropic");
    expect(await store.activeProvider("bob")).toBeNull();
  });
});

describe("chooseProvider", () => {
  it("ignores a preference without a key", () => {
    expect(chooseProvider(["openai"], "anthropic")).toBe("openai");
    expect(chooseProvider([], "anthropic")).toBeNull();
  });
});
