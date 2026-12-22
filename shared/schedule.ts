import { and, asc, eq, gte, isNull, lt, lte, or } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { Db } from "./db/client";
import { scheduleItem } from "./db/schema";
import { fromZoned, zonedParts } from "./time";

/**
 * The person's schedule: events, to dos, and work Clara does at a set time. The agent starts due work
 * from agent/schedules/due-work.ts; everything else is data the person and Clara edit.
 */

export type ScheduleItem = typeof scheduleItem.$inferSelect;

export const ScheduleInputSchema = z
  .object({
    kind: z.enum(["event", "todo", "clara"]),
    title: z.string().trim().min(1).max(160),
    note: z.string().trim().max(400).default(""),
    startsAt: z.iso.datetime({ offset: true }).nullable().default(null),
    durationMinutes: z.number().int().min(15).max(24 * 60).default(60),
    allDay: z.boolean().default(false),
    dueAt: z.iso.datetime({ offset: true }).nullable().default(null),
    prompt: z.string().trim().max(4000).nullable().default(null),
  })
  .refine((v) => v.kind === "todo" || v.startsAt !== null, "Pick a time.")
  .refine((v) => v.kind !== "clara" || Boolean(v.prompt), "Say what Clara should do.");
export type ScheduleInput = z.input<typeof ScheduleInputSchema>;

const toDate = (iso: string | null) => (iso === null ? null : new Date(iso));

export async function addItem(db: Db, ownerId: string, input: ScheduleInput): Promise<ScheduleItem> {
  const v = ScheduleInputSchema.parse(input);
  const [row] = await db
    .insert(scheduleItem)
    .values({
      ...v,
      id: nanoid(),
      ownerId,
      startsAt: toDate(v.startsAt),
      dueAt: toDate(v.dueAt),
      prompt: v.kind === "clara" ? v.prompt : null,
      runState: v.kind === "clara" ? "scheduled" : null,
    })
    .returning();
  return row!;
}

const owned = (ownerId: string, id: string) => and(eq(scheduleItem.id, id), eq(scheduleItem.ownerId, ownerId));

/** Puts an item at a time, or takes a to do off the calendar. Work Clara already began stays put. */
export async function moveItem(db: Db, ownerId: string, id: string, startsAt: Date | null, durationMinutes?: number): Promise<boolean> {
  const rows = await db
    .update(scheduleItem)
    .set({ startsAt, allDay: false, ...(durationMinutes ? { durationMinutes: Math.min(1440, Math.max(15, Math.round(durationMinutes))) } : {}), updatedAt: new Date() })
    .where(
      and(
        owned(ownerId, id),
        startsAt === null ? eq(scheduleItem.kind, "todo") : undefined,
        or(isNull(scheduleItem.runState), eq(scheduleItem.runState, "scheduled")),
      ),
    )
    .returning({ id: scheduleItem.id });
  return rows.length > 0;
}

export async function setDone(db: Db, ownerId: string, id: string, done: boolean): Promise<boolean> {
  const rows = await db
    .update(scheduleItem)
    .set({ doneAt: done ? new Date() : null, updatedAt: new Date() })
    .where(and(owned(ownerId, id), eq(scheduleItem.kind, "todo")))
    .returning({ id: scheduleItem.id });
  return rows.length > 0;
}

export async function removeItem(db: Db, ownerId: string, id: string): Promise<boolean> {
  const rows = await db.delete(scheduleItem).where(owned(ownerId, id)).returning({ id: scheduleItem.id });
  return rows.length > 0;
}

/** Everything between two moments, plus every open to do and those finished since `from`. */
export async function listItems(db: Db, ownerId: string, from: Date, to: Date): Promise<ScheduleItem[]> {
  return db
    .select()
    .from(scheduleItem)
    .where(
      and(
        eq(scheduleItem.ownerId, ownerId),
        or(
          and(gte(scheduleItem.startsAt, new Date(from.getTime() - 86_400_000)), lt(scheduleItem.startsAt, to)),
          and(eq(scheduleItem.kind, "todo"), or(isNull(scheduleItem.doneAt), gte(scheduleItem.doneAt, from))),
        ),
      ),
    )
    .orderBy(asc(scheduleItem.startsAt), asc(scheduleItem.createdAt));
}

/** A start that was claimed but never confirmed is tried again after this long. */
const RETRY_AFTER_MS = 5 * 60_000;

/** Takes the work that is due, so no two workers start the same item. */
export async function claimDue(db: Db, now = new Date()): Promise<ScheduleItem[]> {
  return db
    .update(scheduleItem)
    .set({ runState: "starting", updatedAt: now })
    .where(
      and(
        eq(scheduleItem.kind, "clara"),
        lte(scheduleItem.startsAt, now),
        or(
          eq(scheduleItem.runState, "scheduled"),
          and(eq(scheduleItem.runState, "starting"), lt(scheduleItem.updatedAt, new Date(now.getTime() - RETRY_AFTER_MS))),
        ),
      ),
    )
    .returning();
}

export async function markStarted(db: Db, id: string, sessionId: string): Promise<void> {
  await db.update(scheduleItem).set({ runState: "started", sessionId, runError: null, updatedAt: new Date() }).where(eq(scheduleItem.id, id));
}

export async function markFailed(db: Db, id: string, reason: string): Promise<void> {
  await db.update(scheduleItem).set({ runState: "failed", runError: reason.slice(0, 500), updatedAt: new Date() }).where(eq(scheduleItem.id, id));
}

// ── Suggestions ────────────────────────────────────────────────────────────

export interface Slot {
  start: Date;
  /** Free minutes from `start`. */
  freeMinutes: number;
}

interface Busy {
  startsAt: Date | null;
  durationMinutes: number;
  allDay: boolean;
}

const WORKDAY = { from: 9, to: 18 } as const;

/** The first gap of at least `minutes` in working hours over the next seven days. */
export function findFreeSlot(items: readonly Busy[], minutes: number, now: Date, timeZone: string): Slot | null {
  const busy = items
    .flatMap((i) => (i.startsAt && !i.allDay ? [[i.startsAt.getTime(), i.startsAt.getTime() + i.durationMinutes * 60_000] as const] : []))
    .sort((a, b) => a[0] - b[0]);
  const quarter = 15 * 60_000;
  const earliest = Math.ceil(now.getTime() / quarter) * quarter;
  const today = zonedParts(now, timeZone);
  for (let d = 0; d < 7; d++) {
    const day = { year: today.year, month: today.month, day: today.day + d };
    const open = Math.max(earliest, fromZoned({ ...day, hour: WORKDAY.from }, timeZone).getTime());
    const close = fromZoned({ ...day, hour: WORKDAY.to }, timeZone).getTime();
    let cursor = open;
    for (const [start, end] of [...busy, [close, close] as const]) {
      if (end <= cursor && start < close) continue;
      const until = Math.min(start, close);
      if (until - cursor >= minutes * 60_000) return { start: new Date(cursor), freeMinutes: Math.round((until - cursor) / 60_000) };
      cursor = Math.max(cursor, end);
      if (cursor >= close) break;
    }
  }
  return null;
}

/** The to do worth a slot first: the one due soonest, then the oldest. */
export function nextToSchedule<T extends Pick<ScheduleItem, "kind" | "startsAt" | "doneAt" | "dueAt" | "createdAt">>(items: readonly T[]): T | null {
  const open = items.filter((i) => i.kind === "todo" && i.startsAt === null && i.doneAt === null);
  const due = (i: T) => i.dueAt?.getTime() ?? Number.POSITIVE_INFINITY;
  return [...open].sort((a, b) => (due(a) === due(b) ? a.createdAt.getTime() - b.createdAt.getTime() : due(a) - due(b)))[0] ?? null;
}
