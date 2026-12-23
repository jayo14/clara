import { describe, expect, it, vi } from "vitest";
import { listChats, recordChat } from "../shared/chats";
import { hasNotified, listNotifications, markAllRead, notify, push, setPushTopic, unreadCount } from "../shared/notifications";
import { nextOccurrence, type Repeat, repeatLabel, RepeatSchema } from "../shared/repeat";
import { ROUTINE_IDS, routinePrompt } from "../shared/routines";
import { activeRoutines, addItem, claimDue, listItems, markFailed, markStarted, setRoutine } from "../shared/schedule";
import { addUser, testDb } from "./helpers/db";

const LAGOS = "Africa/Lagos";
const at = (iso: string) => new Date(iso);
const next = (repeat: Repeat, last: string, now: string, tz = LAGOS) => nextOccurrence(repeat, at(last), at(now), tz).toISOString();

describe("repeat", () => {
  it("keeps the wall-clock time when the clocks change", () => {
    // New York leaves daylight saving on 1 November 2026.
    expect(next({ every: "day" }, "2026-10-31T12:00:00Z", "2026-10-31T12:01:00Z", "America/New_York")).toBe("2026-11-01T13:00:00.000Z");
  });
  it("skips the weekend, and anything missed while Clara was off", () => {
    expect(next({ every: "weekday" }, "2026-12-18T07:00:00Z", "2026-12-18T07:00:20Z")).toBe("2026-12-21T07:00:00.000Z");
    expect(next({ every: "day" }, "2026-12-01T07:00:00Z", "2026-12-21T09:00:00Z")).toBe("2026-12-22T07:00:00.000Z");
  });
  it("repeats weekly on its day and monthly within short months", () => {
    expect(next({ every: "week" }, "2026-12-18T15:00:00Z", "2026-12-18T15:00:10Z")).toBe("2026-12-25T15:00:00.000Z");
    expect(next({ every: "month" }, "2027-01-31T08:00:00Z", "2027-01-31T08:00:10Z")).toBe("2027-02-28T08:00:00.000Z");
  });
  it("stays inside the hours that were set", () => {
    const every: Repeat = { every: "hours", hours: 3, from: 10, until: 19 };
    expect(next(every, "2026-12-21T09:00:00Z", "2026-12-21T09:00:10Z")).toBe("2026-12-21T12:00:00.000Z");
    expect(next(every, "2026-12-21T18:00:00Z", "2026-12-21T18:00:10Z")).toBe("2026-12-22T09:00:00.000Z");
    expect(repeatLabel(every)).toBe("Every 3 hours, 10 am to 7 pm");
    expect(RepeatSchema.safeParse({ ...every, until: 9 }).success).toBe(false);
  });
});

describe("repeating work", () => {
  it("puts the next one on the calendar once, also after a failure", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    const first = await addItem(db, "u1", { kind: "clara", title: "Scan", prompt: "Scan", startsAt: "2026-12-21T08:00:00Z", repeat: { every: "day" } });
    const now = at("2026-12-21T08:00:30Z");
    expect(await claimDue(db, now)).toHaveLength(1);
    await markStarted(db, first.id, "s1", now);
    await markStarted(db, first.id, "s1", now);
    const [second, ...more] = (await listItems(db, "u1", now, at("2026-12-28T00:00:00Z"))).filter((i) => i.runState === "scheduled");
    expect(more).toEqual([]);
    expect(second).toMatchObject({ startsAt: at("2026-12-22T08:00:00Z"), seriesId: first.id, prompt: "Scan" });
    await markFailed(db, second!.id, "no key", at("2026-12-22T08:00:10Z"));
    expect(await claimDue(db, at("2026-12-23T08:00:10Z"))).toHaveLength(1);
  });

  it("refuses to repeat an event", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await expect(addItem(db, "u1", { kind: "event", title: "Gym", startsAt: "2026-12-21T08:00:00Z", repeat: { every: "day" } })).rejects.toThrow("Only Clara's work");
  });
});

describe("routines", () => {
  it("turns on for today if the time is still ahead, changes, and turns off", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    const now = at("2026-12-21T06:00:00Z");
    const brief = { hour: 7, minute: 30, repeat: { every: "day" } as const, note: "Ada first" };
    await setRoutine(db, "u1", "brief", brief, now);
    expect((await activeRoutines(db, "u1")).brief).toMatchObject({ startsAt: at("2026-12-21T07:30:00Z"), note: "Ada first", title: "Morning brief" });
    await setRoutine(db, "u1", "brief", { ...brief, hour: 5, minute: 0 }, now);
    expect((await activeRoutines(db, "u1")).brief?.startsAt).toEqual(at("2026-12-22T05:00:00Z"));
    await setRoutine(db, "u1", "review", { hour: 16, minute: 0, repeat: { every: "week" }, note: "" }, now, 5);
    expect((await activeRoutines(db, "u1")).review?.startsAt).toEqual(at("2026-12-25T16:00:00Z"));
    await setRoutine(db, "u1", "brief", null, now);
    expect(Object.keys(await activeRoutines(db, "u1"))).toEqual(["review"]);
  });

  it("writes a request that forbids sending and says what was already told", () => {
    for (const id of ROUTINE_IDS) expect(routinePrompt(id, "")).toContain("Never send, post, book, delete or pay");
    expect(routinePrompt("checkin", "", [{ title: "Sign the lease", body: "" }])).toContain("- Sign the lease");
  });
});

describe("notifications", () => {
  it("shows the chat a quiet routine kept hidden, and tells the same thing once a day", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await recordChat(db, "u1", "s1", "Check-in", null, true);
    expect(await listChats(db, "u1")).toEqual([]);
    const now = at("2026-12-21T09:00:00Z");
    expect(await notify(db, "u1", "s1", { title: "Ada is waiting" }, now)).not.toBeNull();
    expect(await notify(db, "u1", "s1", { title: "Ada is waiting" }, at("2026-12-21T12:00:00Z"))).toBeNull();
    expect(await listChats(db, "u1")).toHaveLength(1);
    expect(await hasNotified(db, "u1", "s1")).toBe(true);
    expect(await unreadCount(db, "u1")).toBe(1);
    await markAllRead(db, "u1");
    expect(await unreadCount(db, "u1")).toBe(0);
    expect(await listNotifications(db, "u2")).toEqual([]);
  });

  it("sends the headline only, and refuses a topic that is easy to guess", async () => {
    const send = vi.fn(async () => new Response("{}"));
    await push("t".repeat(20), { title: "Ada is waiting", kind: "needs_you", sessionId: "s1" }, { BETTER_AUTH_URL: "http://localhost:3000" }, send as unknown as typeof fetch);
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://ntfy.sh");
    expect(JSON.parse(String(init.body))).toEqual({ topic: "t".repeat(20), title: "Clara", message: "Ada is waiting", priority: 4, click: "http://localhost:3000/s/s1" });
    const db = await testDb();
    await expect(setPushTopic(db, "u1", "clara")).rejects.toThrow();
  });
});
