"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "../../../../../shared/db/client";
import { MEMORY_KINDS, type MemoryKind } from "../../../../../shared/memory/rules";
import { forgetAllMemories, forgetMemory, rememberMemory, updateMemory } from "../../../../../shared/memory/store";
import { requireUser } from "@/lib/server";

// Each action re-checks the signed-in user; the client never names whose memory to change.

export interface MemoryActionResult {
  ok: boolean;
  message: string;
}

function asKind(kind: unknown): MemoryKind {
  return (MEMORY_KINDS as readonly unknown[]).includes(kind) ? (kind as MemoryKind) : "fact";
}

export async function addMemoryAction(content: string, kind: string): Promise<MemoryActionResult> {
  const user = await requireUser();
  const r = await rememberMemory(await getDb(), user.userId, {
    content: String(content ?? ""),
    kind: asKind(kind),
    scope: "personal",
    source: "settings",
  });
  revalidatePath("/settings/memory");
  return r.ok ? { ok: true, message: r.duplicate ? "Clara already remembers that." : "Saved." } : { ok: false, message: r.reason };
}

export async function editMemoryAction(id: string, content: string): Promise<MemoryActionResult> {
  const user = await requireUser();
  const r = await updateMemory(await getDb(), user.userId, String(id), { content: String(content ?? ""), source: "settings" });
  revalidatePath("/settings/memory");
  if (!r) return { ok: false, message: "That memory no longer exists." };
  return r.ok ? { ok: true, message: "Updated." } : { ok: false, message: r.reason };
}

export async function confirmMemoryAction(id: string): Promise<MemoryActionResult> {
  const user = await requireUser();
  const r = await updateMemory(await getDb(), user.userId, String(id), { kind: "fact", source: "settings" });
  revalidatePath("/settings/memory");
  return r?.ok ? { ok: true, message: "Marked as a confirmed fact." } : { ok: false, message: "That memory no longer exists." };
}

export async function forgetMemoryAction(id: string): Promise<MemoryActionResult> {
  const user = await requireUser();
  const gone = await forgetMemory(await getDb(), user.userId, String(id));
  revalidatePath("/settings/memory");
  return gone ? { ok: true, message: "Forgotten." } : { ok: false, message: "That memory no longer exists." };
}

export async function forgetAllAction(): Promise<MemoryActionResult> {
  const user = await requireUser();
  const n = await forgetAllMemories(await getDb(), user.userId);
  revalidatePath("/settings/memory");
  return { ok: true, message: n === 0 ? "Nothing to forget." : `Forgot ${n} ${n === 1 ? "memory" : "memories"}.` };
}
