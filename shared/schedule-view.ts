import { fromZoned, zonedParts } from "./zoned";

/** How the Schedules page lays out time. Pure, so the server and the browser agree. */

export type ScheduleView = "day" | "week" | "month";

/** A calendar day as YYYY-MM-DD: the same day whatever the clock. */
export type DayKey = string;

const pad = (n: number) => String(n).padStart(2, "0");
const utc = (key: DayKey) => new Date(`${key}T00:00:00Z`);
const toKey = (d: Date): DayKey => d.toISOString().slice(0, 10);

export function dayKey(at: Date, timeZone: string): DayKey {
  const p = zonedParts(at, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function parseDay(value: string | undefined): DayKey | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const at = utc(value);
  return Number.isNaN(at.getTime()) || toKey(at) !== value ? null : value;
}

export function addDays(key: DayKey, days: number): DayKey {
  const d = utc(key);
  d.setUTCDate(d.getUTCDate() + days);
  return toKey(d);
}

const monday = (key: DayKey) => addDays(key, -((utc(key).getUTCDay() + 6) % 7));

/** The days a view shows: one, Monday to Sunday, or the weeks that cover the month. */
export function daysIn(view: ScheduleView, day: DayKey): DayKey[] {
  if (view === "day") return [day];
  if (view === "week") return Array.from({ length: 7 }, (_, i) => addDays(monday(day), i));
  const first = `${day.slice(0, 8)}01`;
  const start = monday(first);
  const out: DayKey[] = [];
  for (let d = start; out.length % 7 !== 0 || d.slice(0, 7) <= day.slice(0, 7); d = addDays(d, 1)) out.push(d);
  return out;
}

/** The day to open when stepping back or forward from `day`. */
export function step(view: ScheduleView, day: DayKey, by: 1 | -1): DayKey {
  if (view === "day") return addDays(day, by);
  if (view === "week") return addDays(day, 7 * by);
  const d = utc(`${day.slice(0, 8)}01`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return toKey(d);
}

const format = (key: DayKey, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options }).format(utc(key));

/** "Dec 21 – 27, 2026", "Dec 28, 2026 – Jan 3, 2027", "Monday, Dec 21, 2026" or "December 2026". */
export function rangeTitle(view: ScheduleView, day: DayKey): string {
  if (view === "day") return format(day, { weekday: "long", month: "short", day: "numeric", year: "numeric" });
  if (view === "month") return format(day, { month: "long", year: "numeric" });
  const days = daysIn("week", day);
  const [a, b] = [days[0]!, days[6]!];
  const md = { month: "short", day: "numeric" } as const;
  if (a.slice(0, 7) === b.slice(0, 7)) return `${format(a, md)} – ${format(b, { day: "numeric" })}, ${a.slice(0, 4)}`;
  if (a.slice(0, 4) === b.slice(0, 4)) return `${format(a, md)} – ${format(b, md)}, ${a.slice(0, 4)}`;
  return `${format(a, md)}, ${a.slice(0, 4)} – ${format(b, md)}, ${b.slice(0, 4)}`;
}

export const weekdayShort = (key: DayKey) => format(key, { weekday: "short" });
export const dayNumber = (key: DayKey) => Number(key.slice(8));

/** The moment `minutes` after midnight on a day. */
export function atMinutes(key: DayKey, minutes: number, timeZone: string): Date {
  const [year, month, day] = key.split("-").map(Number) as [number, number, number];
  return fromZoned({ year, month, day, hour: Math.floor(minutes / 60), minute: minutes % 60 }, timeZone);
}

export function minutesInto(at: Date, timeZone: string): number {
  const p = zonedParts(at, timeZone);
  return p.hour * 60 + p.minute;
}

/** "9 am", "1:30 pm". */
export function clock(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${h % 12 || 12}${m ? `:${pad(m)}` : ""} ${h < 12 ? "am" : "pm"}`;
}

/** "30 min", "1 hr", "1 hr 30 min". */
export function duration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} hr` : "", m ? `${m} min` : ""].filter(Boolean).join(" ") || "0 min";
}

export interface Lane {
  lane: number;
  lanes: number;
}

/** Puts blocks that overlap side by side. Blocks are minutes into one day. */
export function lanesFor(blocks: readonly { id: string; from: number; to: number }[]): Map<string, Lane> {
  const out = new Map<string, Lane>();
  let group: { id: string; lane: number }[] = [];
  let ends: number[] = [];
  let until = -1;
  const flush = () => {
    for (const g of group) out.set(g.id, { lane: g.lane, lanes: ends.length });
    group = [];
    ends = [];
  };
  for (const b of [...blocks].sort((x, y) => x.from - y.from || y.to - x.to)) {
    if (b.from >= until) flush();
    const free = ends.findIndex((e) => e <= b.from);
    const lane = free === -1 ? ends.length : free;
    ends[lane] = b.to;
    group.push({ id: b.id, lane });
    until = Math.max(...ends);
  }
  flush();
  return out;
}

/** "3 free hours on Thursday afternoon", for a suggestion. */
export function slotPhrase(start: Date, freeMinutes: number, now: Date, timeZone: string): string {
  const hours = Math.floor(freeMinutes / 60);
  const free = hours >= 1 ? `${hours} free ${hours === 1 ? "hour" : "hours"}` : `${freeMinutes} free minutes`;
  const { hour } = zonedParts(start, timeZone);
  const part = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
  const key = dayKey(start, timeZone);
  if (key === dayKey(now, timeZone)) return `${free} this ${part}`;
  if (key === addDays(dayKey(now, timeZone), 1)) return `${free} tomorrow ${part}`;
  return `${free} on ${format(key, { weekday: "long" })} ${part}`;
}
