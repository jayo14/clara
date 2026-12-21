import { describe, expect, it } from "vitest";
import { chatTitle, listChats, recordChat, touchChat } from "../shared/chats";
import { addUser, testDb } from "./helpers/db";

describe("chatTitle", () => {
  it("uses the first message, trimmed and shortened", () => {
    expect(chatTitle("  Research   the\nmarket ")).toBe("Research the market");
    expect(chatTitle("")).toBe("New conversation");
    expect(chatTitle("x".repeat(200))).toHaveLength(78);
  });
});

describe("chat index", () => {
  it("lists only the owner's chats, newest first", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await addUser(db, "u2");
    await recordChat(db, "u1", "s1", "first");
    await recordChat(db, "u1", "s2", "second");
    await recordChat(db, "u2", "s3", "other person");
    await touchChat(db, "u1", "s1");
    const chats = await listChats(db, "u1");
    expect(chats.map((c) => c.sessionId)).toEqual(["s1", "s2"]);
  });

  it("never lets a second user claim a recorded session", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await addUser(db, "u2");
    await recordChat(db, "u1", "s1", "mine");
    await recordChat(db, "u2", "s1", "stolen");
    await touchChat(db, "u2", "s1");
    expect(await listChats(db, "u2")).toEqual([]);
    expect((await listChats(db, "u1"))[0]?.title).toBe("mine");
  });
});
