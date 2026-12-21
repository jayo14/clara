import { describe, expect, it } from "vitest";
import { addItem, claimDue, findFreeSlot, listItems, markStarted, moveItem, nextToSchedule, removeItem, setDone } from "../shared/schedule";
import { fromZoned, greeting, relativeTime, validTimezone, zonedParts } from "../shared/time";
import { addUser, testDb } from "./helpers/db";

const LAGOS = "Africa/Lagos";
const at = (iso: string) => new Date(iso);

describe("schedule", () => {
  it("starts Clara's due work once, and again only if the start was lost", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    const item = await addItem(db, "u1", { kind: "clara", title: "Scan", prompt: "Scan competitors", startsAt: "2026-12-21T12:00:00Z" });
    expect(await claimDue(db, at("2026-12-21T11:59:00Z"))).toEqual([]);
    expect((await claimDue(db, at("2026-12-21T12:00:10Z"))).map((i) => i.id)).toEqual([item.id]);
    expect(await claimDue(db, at("2026-12-21T12:01:00Z"))).toEqual([]);
    expect(await claimDue(db, at("2026-12-21T12:10:00Z"))).toHaveLength(1);
    await markStarted(db, item.id, "s1");
    expect(await claimDue(db, at("2026-12-21T13:00:00Z"))).toEqual([]);
    expect(await moveItem(db, "u1", item.id, at("2026-12-22T12:00:00Z"))).toBe(false);
  });

  it("keeps each person's items to themselves", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await addUser(db, "u2");
    const todo = await addItem(db, "u1", { kind: "todo", title: "Invoice" });
    expect(await setDone(db, "u2", todo.id, true)).toBe(false);
    expect(await removeItem(db, "u2", todo.id)).toBe(false);
    expect(await moveItem(db, "u1", todo.id, at("2026-12-24T14:00:00Z"), 30)).toBe(true);
    expect(await listItems(db, "u1", at("2026-12-21T00:00:00Z"), at("2026-12-28T00:00:00Z"))).toMatchObject([{ title: "Invoice", durationMinutes: 30 }]);
    expect(await listItems(db, "u2", at("2026-12-21T00:00:00Z"), at("2026-12-28T00:00:00Z"))).toEqual([]);
  });

  it("refuses an event without a time and Clara's work without a request", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await expect(addItem(db, "u1", { kind: "event", title: "Lecture" })).rejects.toThrow("Pick a time.");
    await expect(addItem(db, "u1", { kind: "clara", title: "Scan", startsAt: "2026-12-21T12:00:00Z" })).rejects.toThrow("Say what Clara should do.");
  });

  it("suggests the first gap that fits in working hours", () => {
    const busy = [
      { startsAt: at("2026-12-21T08:00:00Z"), durationMinutes: 120, allDay: false },
      { startsAt: at("2026-12-21T10:30:00Z"), durationMinutes: 390, allDay: false },
    ];
    const slot = findFreeSlot(busy, 60, at("2026-12-21T07:00:00Z"), LAGOS);
    expect(slot?.start.toISOString()).toBe("2026-12-22T08:00:00.000Z");
    expect(slot?.freeMinutes).toBe(540);
    expect(findFreeSlot(busy, 30, at("2026-12-21T07:00:00Z"), LAGOS)?.start.toISOString()).toBe("2026-12-21T10:00:00.000Z");
  });

  it("puts the to do due soonest first", () => {
    const todo = (id: string, dueAt: Date | null) => ({ id, kind: "todo" as const, startsAt: null, doneAt: null, dueAt, createdAt: at("2026-12-01T00:00:00Z") });
    expect(nextToSchedule([todo("a", null), todo("b", at("2026-12-25T00:00:00Z"))])?.id).toBe("b");
  });
});

describe("time", () => {
  it("converts wall-clock times, across daylight saving", () => {
    expect(fromZoned({ year: 2026, month: 12, day: 21, hour: 9 }, LAGOS).toISOString()).toBe("2026-12-21T08:00:00.000Z");
    expect(fromZoned({ year: 2026, month: 7, day: 1, hour: 9 }, "America/New_York").toISOString()).toBe("2026-07-01T13:00:00.000Z");
    expect(zonedParts(at("2026-12-21T23:30:00Z"), LAGOS)).toMatchObject({ day: 22, hour: 0, minute: 30, weekday: 2 });
    expect(validTimezone("Mars/Base")).toBe("UTC");
  });

  it("says when, the way people do", () => {
    const now = at("2026-12-21T13:00:00Z");
    const say = (iso: string) => relativeTime(at(iso), now, LAGOS);
    expect([say("2026-12-21T12:59:40Z"), say("2026-12-21T12:56:00Z"), say("2026-12-20T20:00:00Z"), say("2026-12-17T20:00:00Z"), say("2026-12-10T20:00:00Z"), say("2026-11-02T20:00:00Z")]).toEqual([
      "Just now", "4 min ago", "Yesterday", "Thursday", "Last week", "Nov 2",
    ]);
    expect(greeting(now, LAGOS)).toBe("Afternoon");
  });
});
