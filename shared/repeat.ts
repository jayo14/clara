import { z } from "zod";
import { fromZoned, zonedParts } from "./zoned";

/**
 * How work repeats, in the person's own timezone: "8 am" stays 8 am when the clocks change. Pure.
 */
export const RepeatSchema = z.discriminatedUnion("every", [
  z.object({ every: z.literal("day") }),
  z.object({ every: z.literal("weekday") }),
  z.object({ every: z.literal("week") }),
  z.object({ every: z.literal("month") }),
  /** Every few hours, from one hour of the day until another. */
  z
    .object({ every: z.literal("hours"), hours: z.number().int().min(1).max(12), from: z.number().int().min(0).max(23), until: z.number().int().min(1).max(24) })
    .refine((r) => r.until > r.from, "The last hour must be after the first."),
]);
export type Repeat = z.infer<typeof RepeatSchema>;

/**
 * The next time after both `last` and `now`. Times that passed while Clara was off are skipped, so
 * a laptop that slept all weekend doesn't wake up to a queue of old briefs.
 */
export function nextOccurrence(repeat: Repeat, last: Date, now: Date, timeZone: string): Date {
  const after = Math.max(last.getTime(), now.getTime());
  const start = zonedParts(last, timeZone);
  const today = zonedParts(new Date(after), timeZone);

  if (repeat.every === "month") {
    for (let m = 0; ; m++) {
      const index = today.month - 1 + m;
      const year = today.year + Math.floor(index / 12);
      const month = (index % 12) + 1;
      // The 31st becomes the last day of a shorter month.
      const day = Math.min(start.day, new Date(Date.UTC(year, month, 0)).getUTCDate());
      const at = fromZoned({ year, month, day, hour: start.hour, minute: start.minute }, timeZone);
      if (at.getTime() > after) return at;
    }
  }

  for (let d = 0; d < 9; d++) {
    const day = { year: today.year, month: today.month, day: today.day + d };
    const weekday = (today.weekday + d) % 7;
    if (repeat.every === "weekday" && (weekday === 0 || weekday === 6)) continue;
    if (repeat.every === "week" && weekday !== start.weekday) continue;
    const times = repeat.every === "hours" ? hoursOf(repeat).map((hour) => ({ hour, minute: 0 })) : [{ hour: start.hour, minute: start.minute }];
    for (const time of times) {
      const at = fromZoned({ ...day, ...time }, timeZone);
      if (at.getTime() > after) return at;
    }
  }
  throw new Error("Couldn't work out the next time.");
}

function hoursOf(repeat: { hours: number; from: number; until: number }): number[] {
  const out: number[] = [];
  for (let h = repeat.from; h <= Math.min(23, repeat.until); h += repeat.hours) out.push(h);
  return out;
}

const hourLabel = (h: number) => (h % 24 === 0 ? "midnight" : h === 12 ? "noon" : `${h % 12} ${h < 12 ? "am" : "pm"}`);

/** "Every weekday", "Every 3 hours, 9 am to 6 pm". */
export function repeatLabel(repeat: Repeat): string {
  if (repeat.every !== "hours") return `Every ${repeat.every}`;
  return `Every ${repeat.hours === 1 ? "hour" : `${repeat.hours} hours`}, ${hourLabel(repeat.from)} to ${hourLabel(repeat.until)}`;
}
