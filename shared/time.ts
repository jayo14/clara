import { eq } from "drizzle-orm";
import type { Db } from "./db/client";
import { userSettings } from "./db/schema";
import { validTimezone } from "./zoned";

/** Dates in the person's own timezone, for pages rendered on the server and for Clara's tools. */

export * from "./zoned";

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
