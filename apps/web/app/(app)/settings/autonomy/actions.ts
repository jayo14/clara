"use server";

import { revalidatePath } from "next/cache";
import { isAutonomyLevel, setAutonomy } from "../../../../../shared/autonomy";
import { getDb } from "../../../../../shared/db/client";
import { requireUser } from "@/lib/server";

export async function setAutonomyAction(level: string): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  if (!isAutonomyLevel(level)) return { ok: false, message: "Unknown autonomy level." };
  await setAutonomy(await getDb(), user.userId, level);
  revalidatePath("/settings/autonomy");
  return { ok: true, message: "Saved. Clara follows it from her next step, in every chat." };
}
