import { eq } from "drizzle-orm";
import type { Db } from "./db/client";
import { userSettings } from "./db/schema";

/** Dates in the person's own timezone, for pages rendered on the server and for Clara's tools. */

export function validTimezone(value: string | null | undefined): string {
  if (!value) return "UTC";
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
}

export async function getTimezone(db: Db, userId: string): Promise<string> {
  const [row] = await db.select({ timezone: userSettings.timezone }).from(userSettings).where(eq(userSettings.userId, userId));
  return validTimezone(row?.timezone);
}

export async function saveTimezone(db: Db, userId: string, timezone: string): Promise<void> {
  const value = validTimezone(timezone);
  await db
    .insert(userSettings)
    .values({ userId, timezone: value })
    .onConflictDoUpdate({ target: userSettings.userId, set: { timezone: value } });
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** 0 is Sunday. */
  weekday: number;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function zonedParts(at: Date, timeZone: string): ZonedParts {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      weekday: "short",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: WEEKDAYS.indexOf(parts.weekday ?? "Sun"),
  };
}

/** The moment a wall-clock time happens in a timezone. A time skipped by daylight saving lands just after it. */
export function fromZoned(p: { year: number; month: number; day: number; hour?: number; minute?: number }, timeZone: string): Date {
  const wanted = Date.UTC(p.year, p.month - 1, p.day, p.hour ?? 0, p.minute ?? 0);
  let at = wanted;
  for (let i = 0; i < 2; i++) {
    const seen = zonedParts(new Date(at), timeZone);
    at += wanted - Date.UTC(seen.year, seen.month - 1, seen.day, seen.hour, seen.minute);
  }
  return new Date(at);
}

const dayNumber = (p: ZonedParts) => Math.floor(Date.UTC(p.year, p.month - 1, p.day) / 86_400_000);

/** Calendar days from `at` to `now`, in the person's timezone. */
export function daysAgo(at: Date, now: Date, timeZone: string): number {
  return dayNumber(zonedParts(now, timeZone)) - dayNumber(zonedParts(at, timeZone));
}

/** "Just now", "4 min ago", "2 hr ago", "Yesterday", "Thursday", "Last week", then a date. */
export function relativeTime(at: Date, now: Date, timeZone: string): string {
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const days = daysAgo(at, now, timeZone);
  if (days <= 0) return `${Math.floor(minutes / 60)} hr ago`;
  if (days === 1) return "Yesterday";
  if (days < 7) return new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long" }).format(at);
  if (days < 14) return "Last week";
  const sameYear = zonedParts(at, timeZone).year === zonedParts(now, timeZone).year;
  return new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) }).format(at);
}

export function greeting(now: Date, timeZone: string): "Morning" | "Afternoon" | "Evening" {
  const { hour } = zonedParts(now, timeZone);
  return hour < 5 || hour >= 17 ? "Evening" : hour < 12 ? "Morning" : "Afternoon";
}
