import { beforeEach, describe, expect, it } from "vitest";
import { listChats, recordChat } from "../shared/chats";
import type { Db } from "../shared/db/client";
import { rememberMemory, recallMemories } from "../shared/memory/store";
import { assignChat, createProject, deleteProject, getProject, listProjects, projectForChat, updateProject } from "../shared/projects";
import { addUser, testDb } from "./helpers/db";

describe("projects", { timeout: 20_000 }, () => {
  let db: Db;
  beforeEach(async () => {
    db = await testDb();
    await addUser(db, "ada");
    await addUser(db, "bob");
  });

  async function make(owner: string, name: string, instructions = "") {
    const r = await createProject(db, owner, { name, instructions });
    if (!r.ok) throw new Error(r.reason);
    return r.project;
  }

  it("creates, edits and lists only the owner's projects", async () => {
    const p = await make("ada", "  Q1   launch ", "Audience: investors");
    expect(p.name).toBe("Q1 launch");
    await make("bob", "Bob's thing");
    expect((await listProjects(db, "ada")).map((x) => x.name)).toEqual(["Q1 launch"]);
    expect(await getProject(db, "bob", p.id)).toBeNull();
    expect((await updateProject(db, "bob", p.id, { name: "taken" })).ok).toBe(false);
    const u = await updateProject(db, "ada", p.id, { instructions: "Audience: board" });
    expect(u.ok && u.project.instructions).toBe("Audience: board");
    expect((await createProject(db, "ada", { name: " " })).ok).toBe(false);
  });

  it("puts chats in a project and finds a chat's project", async () => {
    const p = await make("ada", "Launch");
    await recordChat(db, "ada", "s1", "hello", p.id);
    await recordChat(db, "ada", "s2", "loose chat");
    expect((await projectForChat(db, "ada", "s1"))?.id).toBe(p.id);
    expect(await projectForChat(db, "ada", "s2")).toBeNull();
    expect(await assignChat(db, "ada", "s2", p.id)).toBe(true);
    expect((await listChats(db, "ada", 50, p.id)).map((c) => c.sessionId).sort()).toEqual(["s1", "s2"]);
    expect(await assignChat(db, "ada", "s2", null)).toBe(true);
    expect(await projectForChat(db, "ada", "s2")).toBeNull();
  });

  it("won't cross owners when assigning or reading", async () => {
    const bobs = await make("bob", "Bob's");
    await recordChat(db, "ada", "s1", "hello", bobs.id); // ignored: not Ada's project
    expect(await projectForChat(db, "ada", "s1")).toBeNull();
    expect(await assignChat(db, "ada", "s1", bobs.id)).toBe(false);
    await recordChat(db, "bob", "s9", "bob chat", bobs.id);
    expect(await assignChat(db, "ada", "s9", null)).toBe(false);
    expect(await projectForChat(db, "ada", "s9")).toBeNull();
  });

  it("deleting a project removes its memory and keeps its chats", async () => {
    const p = await make("ada", "Launch");
    await recordChat(db, "ada", "s1", "hello", p.id);
    await rememberMemory(db, "ada", { content: "Deck is 10 slides", kind: "fact", scope: "project", projectId: p.id, source: "user-stated" });
    expect(await deleteProject(db, "bob", p.id)).toBe(false);
    expect(await deleteProject(db, "ada", p.id)).toBe(true);
    expect(await recallMemories(db, "ada", p.id)).toHaveLength(0);
    expect((await listChats(db, "ada")).map((c) => [c.sessionId, c.projectId])).toEqual([["s1", null]]);
  });
});
