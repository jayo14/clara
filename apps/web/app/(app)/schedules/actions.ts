"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@shared/db/client";
import { addItem, moveItem, removeItem, type ScheduleInput, setDone } from "@shared/schedule";
import { requireUser } from "@/lib/server";

type Result = { ok: true } | { ok: false; message: string };

async function change(run: (owner: string) => Promise<boolean | unknown>, refused: string): Promise<Result> {
  const user = await requireUser();
  try {
    if ((await run(user.userId)) === false) return { ok: false, message: refused };
  } catch (e) {
    const message = e instanceof z.ZodError ? e.issues[0]?.message : undefined;
    return { ok: false, message: message ?? "That didn't save. Try again." };
  }
  revalidatePath("/schedules");
  return { ok: true };
}

export async function addItemAction(input: ScheduleInput): Promise<Result> {
  return change(async (owner) => addItem(await getDb(), owner, input), "");
}

export async function moveItemAction(id: string, startsAt: string | null, minutes?: number): Promise<Result> {
  const at = startsAt === null ? null : new Date(startsAt);
  if (at && Number.isNaN(at.getTime())) return { ok: false, message: "Pick a time." };
  return change(async (owner) => moveItem(await getDb(), owner, String(id), at, typeof minutes === "number" ? minutes : undefined), "Clara already started this one, so it stays where it is.");
}

export async function setDoneAction(id: string, done: boolean): Promise<Result> {
  return change(async (owner) => setDone(await getDb(), owner, String(id), done === true), "That to do is gone.");
}

export async function removeItemAction(id: string): Promise<Result> {
  return change(async (owner) => removeItem(await getDb(), owner, String(id)), "That's already gone.");
}
