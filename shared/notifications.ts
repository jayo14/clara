import { and, count, desc, eq, gte, isNull } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { Db } from "./db/client";
import { chat, notification, userSettings } from "./db/schema";

/** What Clara tells a person outside the chat: the Inbox page, and their phone when they set that up. */

export type Notification = typeof notification.$inferSelect;

export const NotifyInput = z.object({
  kind: z.enum(["update", "needs_you", "problem"]).default("update"),
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().max(600).default(""),
});
export type NotifyInput = z.input<typeof NotifyInput>;

const DAY = 86_400_000;

/**
 * Saves one notification and shows its chat, which a quiet routine had kept out of the list. The same
 * title within a day is dropped, so a problem that keeps happening is told once.
 */
export async function notify(db: Db, ownerId: string, sessionId: string | null, input: NotifyInput, now = new Date()): Promise<Notification | null> {
  const v = NotifyInput.parse(input);
  const [same] = await db
    .select({ id: notification.id })
    .from(notification)
    .where(and(eq(notification.ownerId, ownerId), eq(notification.title, v.title), gte(notification.createdAt, new Date(now.getTime() - DAY))))
    .limit(1);
  if (same) return null;
  const [row] = await db.insert(notification).values({ ...v, id: nanoid(), ownerId, sessionId, createdAt: now }).returning();
  if (sessionId) await db.update(chat).set({ quiet: false }).where(and(eq(chat.sessionId, sessionId), eq(chat.ownerId, ownerId)));
  return row ?? null;
}

export async function listNotifications(db: Db, ownerId: string, limit = 50): Promise<Notification[]> {
  return db.select().from(notification).where(eq(notification.ownerId, ownerId)).orderBy(desc(notification.createdAt)).limit(limit);
}

export async function toldSince(db: Db, ownerId: string, since: Date): Promise<Notification[]> {
  return db
    .select()
    .from(notification)
    .where(and(eq(notification.ownerId, ownerId), gte(notification.createdAt, since)))
    .orderBy(desc(notification.createdAt))
    .limit(20);
}

export async function hasNotified(db: Db, ownerId: string, sessionId: string): Promise<boolean> {
  const rows = await db.select({ id: notification.id }).from(notification).where(and(eq(notification.ownerId, ownerId), eq(notification.sessionId, sessionId))).limit(1);
  return rows.length > 0;
}

export async function unreadCount(db: Db, ownerId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(notification).where(and(eq(notification.ownerId, ownerId), isNull(notification.readAt)));
  return row?.n ?? 0;
}

export async function markAllRead(db: Db, ownerId: string): Promise<void> {
  await db.update(notification).set({ readAt: new Date() }).where(and(eq(notification.ownerId, ownerId), isNull(notification.readAt)));
}

// ── Phone ──────────────────────────────────────────────────────────────────

/** An ntfy topic works like a password: whoever knows it can read it, so it must be hard to guess. */
export const PushTopic = z.string().trim().regex(/^[A-Za-z0-9_-]{16,64}$/, "Use 16 to 64 letters, digits, dashes or underscores.");

export const newPushTopic = () => `clara-${nanoid(24)}`;

export async function pushTopic(db: Db, ownerId: string): Promise<string | null> {
  const [row] = await db.select({ topic: userSettings.pushTopic }).from(userSettings).where(eq(userSettings.userId, ownerId));
  return row?.topic ?? null;
}

export async function setPushTopic(db: Db, ownerId: string, topic: string | null): Promise<void> {
  const value = topic === null ? null : PushTopic.parse(topic);
  await db.insert(userSettings).values({ userId: ownerId, pushTopic: value }).onConflictDoUpdate({ target: userSettings.userId, set: { pushTopic: value } });
}

/**
 * Sends one to the person's phone through ntfy. Only the title goes: the details may quote email, and
 * the push service can read what it carries. The server comes from the environment, never from a person.
 */
export async function push(topic: string, item: Pick<Notification, "title" | "kind" | "sessionId">, env: Record<string, string | undefined> = process.env, fetchImpl: typeof fetch = fetch): Promise<void> {
  const server = (env.CLARA_NTFY_SERVER?.trim() || "https://ntfy.sh").replace(/\/+$/, "");
  const base = env.CLARA_PUBLIC_URL?.trim() || env.BETTER_AUTH_URL?.trim();
  const click = base ? new URL(item.sessionId ? `/s/${encodeURIComponent(item.sessionId)}` : "/inbox", base).href : undefined;
  const response = await fetchImpl(server, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ topic, title: "Clara", message: item.title, priority: item.kind === "update" ? 3 : 4, ...(click ? { click } : {}) }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`The push service answered ${response.status}.`);
}

/** Saves a notification and sends it to the phone. A push that fails leaves it in the Inbox. */
export async function tell(db: Db, ownerId: string, sessionId: string | null, input: NotifyInput): Promise<Notification | null> {
  const item = await notify(db, ownerId, sessionId, input);
  if (!item) return null;
  const topic = await pushTopic(db, ownerId);
  if (topic) await push(topic, item).catch((error: unknown) => console.warn("clara: couldn't push a notification:", error instanceof Error ? error.message : error));
  return item;
}
