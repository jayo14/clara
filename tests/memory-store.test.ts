import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../shared/db/client";
import { project } from "../shared/db/schema";
import { MEMORY_LIMITS } from "../shared/memory/rules";
import { forgetAllMemories, forgetMemory, listMemories, recallMemories, rememberMemory, updateMemory } from "../shared/memory/store";
import { addUser, testDb } from "./helpers/db";

describe("memory store", { timeout: 20_000 }, () => {
  let db: Db;
  beforeEach(async () => {
    db = await testDb();
    await addUser(db, "ada");
    await addUser(db, "bob");
    await db.insert(project).values([
      { id: "p_ada", ownerId: "ada", name: "Launch" },
      { id: "p_bob", ownerId: "bob", name: "Bob's" },
    ]);
  });

  const pref = (content: string, extra: object = {}) => ({ content, kind: "preference" as const, scope: "personal" as const, source: "user-stated" as const, ...extra });

  it("saves a memory with provenance", async () => {
    const r = await rememberMemory(db, "ada", pref("Prefers concise replies", { sourceSessionId: "s1" }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.item).toMatchObject({ kind: "preference", scope: "personal", source: "user-stated", sourceSessionId: "s1", projectId: null });
    expect(r.item.id).toMatch(/^mem_/);
  });

  it("refuses secrets", async () => {
    const r = await rememberMemory(db, "ada", pref("My password is correct-horse"));
    expect(r).toEqual({ ok: false, reason: expect.stringMatching(/password/) });
    expect(await listMemories(db, "ada")).toHaveLength(0);
  });

  it("keeps one copy of a repeated statement and of a retried save", async () => {
    await rememberMemory(db, "ada", pref("Uses metric units"));
    const again = await rememberMemory(db, "ada", pref("Uses  metric units "));
    expect(again.ok && again.duplicate).toBe(true);
    const a = await rememberMemory(db, "ada", pref("Works in Lagos", { idempotencyKey: "op-1" }));
    const b = await rememberMemory(db, "ada", pref("Works in Lagos, Nigeria", { idempotencyKey: "op-1" }));
    expect(a.ok && b.ok && a.item.id === b.item.id).toBe(true);
    expect(await listMemories(db, "ada")).toHaveLength(2);
  });

  it("never reads or changes another user's memory", async () => {
    const r = await rememberMemory(db, "ada", pref("Ada's secret project codename is Bluebird"));
    if (!r.ok) throw new Error("save failed");
    expect(await listMemories(db, "bob")).toHaveLength(0);
    expect(await recallMemories(db, "bob", null)).toHaveLength(0);
    expect(await forgetMemory(db, "bob", r.item.id)).toBe(false);
    expect(await updateMemory(db, "bob", r.item.id, { content: "hijacked" })).toBeNull();
    expect(await forgetAllMemories(db, "bob")).toBe(0);
    expect((await listMemories(db, "ada"))[0]?.content).toBe("Ada's secret project codename is Bluebird");
  });

  it("scopes project memory to its own project and owner", async () => {
    expect((await rememberMemory(db, "ada", pref("Audience is investors", { scope: "project", projectId: "p_bob" }))).ok).toBe(false);
    expect((await rememberMemory(db, "ada", pref("Audience is investors", { scope: "project" }))).ok).toBe(false);
    await rememberMemory(db, "ada", pref("Audience is investors", { scope: "project", projectId: "p_ada" }));
    await rememberMemory(db, "ada", pref("Prefers tables"));
    expect((await recallMemories(db, "ada", null)).map((m) => m.content)).toEqual(["Prefers tables"]);
    expect((await recallMemories(db, "ada", "p_ada")).map((m) => m.content).sort()).toEqual(["Audience is investors", "Prefers tables"]);
  });

  it("updates and forgets on request", async () => {
    const r = await rememberMemory(db, "ada", { ...pref("Likely a designer"), kind: "assumption", source: "inferred" });
    if (!r.ok) throw new Error("save failed");
    const u = await updateMemory(db, "ada", r.item.id, { content: "Is a product designer", kind: "fact", source: "user-stated" });
    expect(u?.ok && u.item).toMatchObject({ content: "Is a product designer", kind: "fact", source: "user-stated" });
    expect(await forgetMemory(db, "ada", r.item.id)).toBe(true);
    expect(await listMemories(db, "ada")).toHaveLength(0);
  });

  it("stops at the per-user limit", async () => {
    const rows = Array.from({ length: MEMORY_LIMITS.maxItemsPerUser }, (_, i) => pref(`Note number ${i}`));
    for (const row of rows) await rememberMemory(db, "ada", row);
    const r = await rememberMemory(db, "ada", pref("One too many"));
    expect(r.ok).toBe(false);
    expect((await rememberMemory(db, "bob", pref("Bob is unaffected"))).ok).toBe(true);
  }, 60_000);
});
