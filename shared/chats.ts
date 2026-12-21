import { and, desc, eq } from "drizzle-orm";
import type { Db } from "./db/client";
import { chat } from "./db/schema";

/**
 * The per-user chat list. eve stores the conversation and enforces session ownership;
 * this index only lets the web app list a person's own sessions with a title.
 */

export function chatTitle(firstMessage: string): string {
  const line = firstMessage.replace(/\s+/g, " ").trim();
  if (line.length === 0) return "New conversation";
  return line.length > 80 ? `${line.slice(0, 77).trimEnd()}…` : line;
}

/** Records a session for its owner. A session already claimed by someone else is left alone. */
export async function recordChat(db: Db, ownerId: string, sessionId: string, firstMessage: string): Promise<void> {
  await db
    .insert(chat)
    .values({ sessionId, ownerId, title: chatTitle(firstMessage) })
    .onConflictDoNothing({ target: chat.sessionId });
}

export async function touchChat(db: Db, ownerId: string, sessionId: string): Promise<void> {
  await db
    .update(chat)
    .set({ updatedAt: new Date() })
    .where(and(eq(chat.sessionId, sessionId), eq(chat.ownerId, ownerId)));
}

export interface ChatSummary {
  sessionId: string;
  title: string;
  updatedAt: string;
}

export async function listChats(db: Db, ownerId: string, limit = 50): Promise<ChatSummary[]> {
  const rows = await db
    .select()
    .from(chat)
    .where(eq(chat.ownerId, ownerId))
    .orderBy(desc(chat.updatedAt))
    .limit(limit);
  return rows.map((r) => ({ sessionId: r.sessionId, title: r.title, updatedAt: r.updatedAt.toISOString() }));
}
