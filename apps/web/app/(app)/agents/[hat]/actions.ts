"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@shared/db/client";
import { hatById, saveHatPreferences } from "@shared/hats";
import { requireUser } from "@/lib/server";

export async function saveHatAction(hat: string, input: { instructions: string; toolCalls: number | null; minutes: number | null }): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  const target = hatById(String(hat))?.target;
  if (!target) return { ok: false, message: "That hat isn't in service yet." };
  const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
  const minutes = number(input?.minutes);
  await saveHatPreferences(await getDb(), user.userId, target, {
    instructions: String(input?.instructions ?? ""),
    maxToolCalls: number(input?.toolCalls),
    maxDurationMs: minutes === null ? null : minutes * 60_000,
  });
  revalidatePath(`/agents/${hat}`);
  return { ok: true, message: "Saved. Clara follows it from her next assignment." };
}
