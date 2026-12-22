"use server";

import { getDb } from "@shared/db/client";
import { saveTimezone } from "@shared/time";
import { requireUser } from "@/lib/server";

export async function saveTimezoneAction(timezone: string): Promise<void> {
  const user = await requireUser();
  await saveTimezone(await getDb(), user.userId, String(timezone).slice(0, 64));
}
