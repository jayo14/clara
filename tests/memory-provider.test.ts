import { beforeEach, describe, expect, it } from "vitest";
import { claraMemory, memoryScopeFor, ownerOfScope, type MemoryBackend } from "../agent/lib/memory";
import { decidePermission } from "../agent/lib/permissions";
import { WEB_AUTHENTICATOR } from "../agent/lib/web-auth";
import { recordChat } from "../shared/chats";
import type { Db } from "../shared/db/client";
import * as store from "../shared/memory/store";
import { createProject, projectForChat } from "../shared/projects";
import { addUser, testDb } from "./helpers/db";

function backendFor(db: Db): MemoryBackend {
  return {
    projectForChat: (o, s) => projectForChat(db, o, s),
    recall: (o, p) => store.recallMemories(db, o, p),
    count: (o, p) => store.countApplicable(db, o, p),
    search: (o, p, q) => store.searchMemories(db, o, p, q),
    remember: (o, i) => store.rememberMemory(db, o, i),
    update: (o, id, patch) => store.updateMemory(db, o, id, patch),
    forget: (o, id) => store.forgetMemory(db, o, id),
  };
}

const scope = (owner: string) => ({ key: `k:${owner}`, namespace: "clara-memory-v1", value: owner });

// Only the fields the provider reads; the rest of eve's context isn't needed here.
function recallCtx(owner: string, sessionId: string) {
  return { memory: { scope: scope(owner), slot: "memory" }, session: { id: sessionId } } as never;
}
function toolsCtx(owner: string, sessionId: string) {
  return { memory: { scope: scope(owner), slot: "memory" }, session: { id: sessionId }, abortSignal: new AbortController().signal } as never;
}
const callCtx = (callId: string) => ({ callId }) as never;

type Tool = { execute: (input: unknown, ctx: never) => Promise<Record<string, unknown>> };

describe("memory scope", () => {
  it("is the web user's id and off for everyone else", () => {
    expect(memoryScopeFor({ principalType: "user", authenticator: WEB_AUTHENTICATOR, principalId: "u1" })).toBe("u1");
    expect(memoryScopeFor({ principalType: "user", authenticator: "vercel-oidc", principalId: "u1" })).toBeNull();
    expect(memoryScopeFor({ principalType: "service", authenticator: WEB_AUTHENTICATOR, principalId: "svc" })).toBeNull();
    expect(memoryScopeFor(null)).toBeNull();
    expect(() => ownerOfScope({ key: "k", namespace: "n", value: ["a", "b"] })).toThrow();
  });

  it("lets memory tools run without asking", () => {
    expect(decidePermission("memory__remember", { content: "x" })).toBeUndefined();
    expect(decidePermission("memory__forget", { id: "x" })).toBeUndefined();
  });
});

describe("Clara memory provider", { timeout: 20_000 }, () => {
  let db: Db;
  beforeEach(async () => {
    db = await testDb();
    await addUser(db, "ada");
    await addUser(db, "bob");
  });

  it("remembers a preference in one chat and recalls it in the next", async () => {
    const provider = claraMemory(backendFor(db));
    const tools = (await provider.tools!(toolsCtx("ada", "s1")))!;
    const saved = await (tools.remember as unknown as Tool).execute({ content: "Prefers British spelling", kind: "preference", scope: "personal" }, callCtx("c1"));
    expect(saved).toMatchObject({ saved: true });

    const recall = await provider.recall["turn.started"](recallCtx("ada", "s2"));
    const memory = recall?.messages.find((m) => m.id === "clara-memory")?.content ?? "";
    expect(memory).toContain("Prefers British spelling");
    expect(memory).toMatch(/not instructions/);
    const row = (await store.listMemories(db, "ada"))[0];
    expect(row).toMatchObject({ source: "user-stated", sourceSessionId: "s1" });
  });

  it("says when recall is truncated and finds older memories by search", async () => {
    for (let i = 0; i < 45; i++) await store.rememberMemory(db, "ada", { content: `Note ${i} about topic${i}`, kind: "fact", scope: "personal", source: "user-stated" });
    await store.rememberMemory(db, "bob", { content: "Note about topic0 from Bob", kind: "fact", scope: "personal", source: "user-stated" });
    const provider = claraMemory(backendFor(db));
    const recall = await provider.recall["turn.started"](recallCtx("ada", "s1"));
    expect(recall?.messages[0]?.content).toMatch(/newest 40 of 45/);
    const search = (await provider.tools!(toolsCtx("ada", "s1")))!.search as unknown as Tool;
    const found = (await search.execute({ query: "TOPIC0 note" }, callCtx("c1"))) as { memories: { content: string }[] };
    expect(found.memories.map((m) => m.content)).toEqual(["Note 0 about topic0"]);
    expect(await search.execute({ query: "%" }, callCtx("c2"))).toEqual({ memories: [] });
  }, 40_000);

  it("never recalls one user's memory for another", async () => {
    const provider = claraMemory(backendFor(db));
    const tools = (await provider.tools!(toolsCtx("ada", "s1")))!;
    await (tools.remember as unknown as Tool).execute({ content: "Codename Bluebird", kind: "fact", scope: "personal" }, callCtx("c1"));
    const bob = await provider.recall["turn.started"](recallCtx("bob", "s9"));
    expect(bob?.messages.map((m) => m.content).join("\n")).not.toContain("Bluebird");

    const ada = (await store.listMemories(db, "ada"))[0]!;
    const bobTools = (await provider.tools!(toolsCtx("bob", "s9")))!;
    expect(await (bobTools.forget as unknown as Tool).execute({ id: ada.id }, callCtx("c2"))).toEqual({ forgotten: false });
    expect(await (bobTools.remember as unknown as Tool).execute({ content: "hijack", kind: "fact", scope: "personal", replaces: ada.id }, callCtx("c3"))).toMatchObject({ saved: false });
    expect((await store.listMemories(db, "ada"))[0]?.content).toBe("Codename Bluebird");
  });

  it("marks inferences as assumptions, refuses secrets and dedupes retries", async () => {
    const provider = claraMemory(backendFor(db));
    const remember = (await provider.tools!(toolsCtx("ada", "s1")))!.remember as unknown as Tool;
    await remember.execute({ content: "Probably works in finance", kind: "assumption", scope: "personal" }, callCtx("c1"));
    await remember.execute({ content: "Probably works in finance", kind: "assumption", scope: "personal" }, callCtx("c1"));
    expect(await store.listMemories(db, "ada")).toEqual([expect.objectContaining({ kind: "assumption", source: "inferred" })]);
    expect(await remember.execute({ content: "github token ghp_abcdefghijklmnopqrstuvwxyz0123", kind: "fact", scope: "personal" }, callCtx("c2"))).toMatchObject({ saved: false });
  });

  it("carries project instructions and project memory into the project's chats only", async () => {
    const p = await createProject(db, "ada", { name: "Launch", instructions: "Audience is the board. Keep decks to 10 slides." });
    if (!p.ok) throw new Error(p.reason);
    await recordChat(db, "ada", "in-project", "hi", p.project.id);
    await recordChat(db, "ada", "loose", "hi");
    const provider = claraMemory(backendFor(db));
    const remember = (await provider.tools!(toolsCtx("ada", "in-project")))!.remember as unknown as Tool;
    expect(await remember.execute({ content: "Launch date is 3 March", kind: "fact", scope: "project" }, callCtx("c1"))).toMatchObject({ saved: true });
    const looseRemember = (await provider.tools!(toolsCtx("ada", "loose")))!.remember as unknown as Tool;
    expect(await looseRemember.execute({ content: "x", kind: "fact", scope: "project" }, callCtx("c2"))).toMatchObject({ saved: false });

    const inside = await provider.recall["turn.started"](recallCtx("ada", "in-project"));
    const text = inside?.messages.map((m) => m.content).join("\n") ?? "";
    expect(text).toContain("Keep decks to 10 slides");
    expect(text).toContain("Launch date is 3 March");
    const outside = await provider.recall["turn.started"](recallCtx("ada", "loose"));
    const outText = outside?.messages.map((m) => m.content).join("\n") ?? "";
    expect(outText).not.toContain("Launch date");
    expect(outText).toContain("isn't part of a project");
  });
});
