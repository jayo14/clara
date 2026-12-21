import { describe, expect, it } from "vitest";
import { calendarEvents } from "../shared/connectors/google-calendar";
import { atMinutes, clock, daysIn, duration, lanesFor, parseDay, rangeTitle, slotPhrase, step } from "../shared/schedule-view";

describe("schedule layout", () => {
  it("shows Monday to Sunday for a week, and whole weeks for a month", () => {
    expect(daysIn("week", "2026-12-23")).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
    const month = daysIn("month", "2026-12-23");
    expect(month[0]).toBe("2026-11-30");
    expect(month.at(-1)).toBe("2027-01-03");
    expect(month.length % 7).toBe(0);
  });

  it("titles each range", () => {
    expect(rangeTitle("week", "2026-12-23")).toBe("Dec 21 – 27, 2026");
    expect(rangeTitle("week", "2026-12-30")).toBe("Dec 28, 2026 – Jan 3, 2027");
    expect(rangeTitle("month", "2026-12-23")).toBe("December 2026");
  });

  it("steps by the view, landing on the first of a month", () => {
    expect(step("month", "2026-01-31", 1)).toBe("2026-02-01");
    expect(step("week", "2026-12-21", -1)).toBe("2026-12-14");
  });

  it("refuses days that don't exist", () => {
    expect(parseDay("2026-02-30")).toBeNull();
    expect(parseDay("tomorrow")).toBeNull();
    expect(parseDay("2026-12-21")).toBe("2026-12-21");
  });

  it("reads wall-clock minutes in the person's timezone", () => {
    expect(atMinutes("2026-12-21", 9 * 60, "Africa/Lagos").toISOString()).toBe("2026-12-21T08:00:00.000Z");
    expect(clock(0)).toBe("12 am");
    expect(clock(13 * 60 + 30)).toBe("1:30 pm");
    expect(duration(90)).toBe("1 hr 30 min");
  });

  it("puts overlapping blocks side by side and leaves the rest full width", () => {
    const lanes = lanesFor([
      { id: "a", from: 60, to: 180 },
      { id: "b", from: 90, to: 120 },
      { id: "c", from: 120, to: 150 },
      { id: "d", from: 180, to: 240 },
    ]);
    expect(lanes.get("a")).toEqual({ lane: 0, lanes: 2 });
    expect(lanes.get("b")).toEqual({ lane: 1, lanes: 2 });
    expect(lanes.get("c")).toEqual({ lane: 1, lanes: 2 });
    expect(lanes.get("d")).toEqual({ lane: 0, lanes: 1 });
  });

  it("describes a free slot", () => {
    const now = new Date("2026-12-21T12:00:00Z");
    expect(slotPhrase(new Date("2026-12-24T13:00:00Z"), 200, now, "UTC")).toBe("3 free hours on Thursday afternoon");
    expect(slotPhrase(new Date("2026-12-22T09:00:00Z"), 45, now, "UTC")).toBe("45 free minutes tomorrow morning");
  });
});

describe("Google Calendar events", () => {
  it("reads timed and all-day events and drops cancelled ones", async () => {
    let asked = "";
    const fake: typeof fetch = async (input) => {
      asked = String(input);
      return Response.json({
        items: [
          { id: "1", summary: "Demo", start: { dateTime: "2026-12-24T10:00:00+01:00" }, end: { dateTime: "2026-12-24T11:00:00+01:00" }, hangoutLink: "https://meet.google.com/x", htmlLink: "javascript:alert(1)" },
          { id: "2", summary: "Christmas Day", start: { date: "2026-12-25" }, end: { date: "2026-12-26" } },
          { id: "3", status: "cancelled" },
        ],
      });
    };
    const events = await calendarEvents("t", new Date("2026-12-21T00:00:00Z"), new Date("2026-12-28T00:00:00Z"), fake);
    expect(asked).toContain("timeMin=2026-12-21");
    expect(events).toMatchObject([
      { id: "google:1", minutes: 60, allDay: false, place: "Google Meet", url: null },
      { id: "google:2", allDay: true, day: "2026-12-25" },
    ]);
  });
});
