import { and, desc, eq } from "drizzle-orm";
import type { Db } from "./db/client";
import { chat, project } from "./db/schema";

/**
 * The per-user chat list. eve stores the conversation and enforces session ownership;
 * this index only lets the web app list a person's own sessions with a title.
 */

export function chatTitle(firstMessage: string): string {
  const line = firstMessage.replace(/\s+/g, " ").trim();
  if (line.length === 0) return "New conversation";
  return line.length > 80 ? `${line.slice(0, 77).trimEnd()}…` : line;
}

/**
 * Records a session for its owner, optionally inside one of the owner's projects. A session
 * already claimed by someone else is left alone, and a project the owner doesn't hold is ignored.
 */
export async function recordChat(db: Db, ownerId: string, sessionId: string, firstMessage: string, projectId?: string | null, quiet = false): Promise<void> {
  let inProject: string | null = null;
  if (projectId) {
    const rows = await db.select({ id: project.id }).from(project).where(and(eq(project.id, projectId), eq(project.ownerId, ownerId))).limit(1);
    inProject = rows[0]?.id ?? null;
  }
  await db
    .insert(chat)
    .values({ sessionId, ownerId, title: chatTitle(firstMessage), projectId: inProject, quiet })
    // The agent may have opened the row first (agent/hooks/task-record.ts). Name it once, never rename.
    .onConflictDoUpdate({
      target: chat.sessionId,
      set: { title: chatTitle(firstMessage), projectId: inProject, quiet },
      setWhere: and(eq(chat.ownerId, ownerId), eq(chat.title, "New conversation")),
    });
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
  projectId: string | null;
  updatedAt: string;
}

/** The owner's chats, newest first; with `projectId`, only that project's. */
export async function listChats(db: Db, ownerId: string, limit = 50, projectId?: string): Promise<ChatSummary[]> {
  const rows = await db
    .select()
    .from(chat)
    .where(and(eq(chat.ownerId, ownerId), eq(chat.quiet, false), projectId ? eq(chat.projectId, projectId) : undefined))
    .orderBy(desc(chat.updatedAt))
    .limit(limit);
  return rows.map((r) => ({ sessionId: r.sessionId, title: r.title, projectId: r.projectId, updatedAt: r.updatedAt.toISOString() }));
}
