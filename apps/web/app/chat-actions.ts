"use server";

import { recordChat, touchChat } from "../../../shared/chats";
import { getDb } from "../../../shared/db/client";
import { requireUser } from "@/lib/server";

export async function recordChatAction(sessionId: string, firstMessage: string, projectId?: string): Promise<void> {
  const user = await requireUser();
  if (typeof sessionId !== "string" || sessionId.length === 0 || sessionId.length > 200) return;
  await recordChat(await getDb(), user.userId, sessionId, String(firstMessage ?? "").slice(0, 2_000), typeof projectId === "string" ? projectId : null);
}

export async function touchChatAction(sessionId: string): Promise<void> {
  const user = await requireUser();
  if (typeof sessionId !== "string" || sessionId.length === 0) return;
  await touchChat(await getDb(), user.userId, sessionId);
}
