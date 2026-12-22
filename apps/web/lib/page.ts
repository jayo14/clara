import "server-only";
import { cache } from "react";
import { getDb } from "@shared/db/client";
import { getTimezone } from "@shared/time";
import { requireUser } from "./server";

/** What every signed-in page starts from: the person, the database, and their clock. */
export const pageContext = cache(async () => {
  const user = await requireUser();
  const db = await getDb();
  return { user, db, timeZone: await getTimezone(db, user.userId), now: new Date() };
});

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || "there";

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "?") + (words.length > 1 ? (words.at(-1)?.[0] ?? "") : "")).toUpperCase();
}
