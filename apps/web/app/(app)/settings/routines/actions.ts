"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@shared/db/client";
import { newPushTopic, push, pushTopic, setPushTopic } from "@shared/notifications";
import { RepeatSchema } from "@shared/repeat";
import { ROUTINE_IDS } from "@shared/routines";
import { setRoutine } from "@shared/schedule";
import { requireUser } from "@/lib/server";

type Result = { ok: boolean; message: string };

const RoutineInput = z.object({
  id: z.enum(ROUTINE_IDS),
  on: z.boolean(),
  hour: z.number().int().min(0).max(23),
  minute: z.number().int().min(0).max(59),
  weekday: z.number().int().min(0).max(6).optional(),
  repeat: RepeatSchema,
  note: z.string().max(1000),
});

export async function saveRoutineAction(input: unknown): Promise<Result> {
  const user = await requireUser();
  const parsed = RoutineInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the times." };
  const { id, on, weekday, ...setting } = parsed.data;
  await setRoutine(await getDb(), user.userId, id, on ? setting : null, new Date(), weekday);
  revalidatePath("/settings/routines");
  revalidatePath("/schedules");
  return { ok: true, message: on ? "Saved." : "Turned off." };
}

export async function phoneAction(on: boolean): Promise<Result> {
  const user = await requireUser();
  await setPushTopic(await getDb(), user.userId, on ? newPushTopic() : null);
  revalidatePath("/settings/routines");
  return { ok: true, message: on ? "Now subscribe to the topic below in the ntfy app." : "Clara won't notify your phone any more." };
}

export async function testPhoneAction(): Promise<Result> {
  const user = await requireUser();
  const topic = await pushTopic(await getDb(), user.userId);
  if (!topic) return { ok: false, message: "Turn on phone notifications first." };
  try {
    await push(topic, { title: "This is how Clara will reach you.", kind: "update", sessionId: null });
    return { ok: true, message: "Sent. It should arrive in a few seconds." };
  } catch {
    return { ok: false, message: "The push service didn't take it. Try again in a minute." };
  }
}
