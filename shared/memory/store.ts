import { randomUUID } from "node:crypto";
import { and, count, desc, eq, ilike, isNull, or } from "drizzle-orm";
import type { Db } from "../db/client";
import { memoryItem, project } from "../db/schema";
import {
  checkMemoryContent,
  MEMORY_LIMITS,
  type MemoryKind,
  type MemoryScopeKind,
  type MemorySource,
  type RecalledMemory,
} from "./rules";

/**
 * Per-user long-term memory. Every query is filtered by the owner, which only ever comes from
 * trusted sign-in (never from model input), so one person's memory can't reach another's.
 */

export interface MemoryRecord extends RecalledMemory {
  projectId: string | null;
  sourceSessionId: string | null;
  createdAt: Date;
}

export interface RememberInput {
  content: string;
  kind: MemoryKind;
  scope: MemoryScopeKind;
  projectId?: string | null;
  source: MemorySource;
  sourceSessionId?: string | null;
  idempotencyKey?: string | null;
}

export type RememberResult = { ok: true; item: MemoryRecord; duplicate: boolean } | { ok: false; reason: string };

function toRecord(r: typeof memoryItem.$inferSelect): MemoryRecord {
  return {
    id: r.id,
    kind: r.kind,
    scope: r.scope,
    source: r.source,
    content: r.content,
    projectId: r.projectId,
    sourceSessionId: r.sourceSessionId,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

async function ownsProject(db: Db, ownerId: string, projectId: string): Promise<boolean> {
  const rows = await db.select({ id: project.id }).from(project).where(and(eq(project.id, projectId), eq(project.ownerId, ownerId))).limit(1);
  return rows.length > 0;
}

export async function rememberMemory(db: Db, ownerId: string, input: RememberInput): Promise<RememberResult> {
  const check = checkMemoryContent(input.content);
  if (!check.ok) return check;
  const projectId = input.scope === "project" ? (input.projectId ?? null) : null;
  if (input.scope === "project") {
    if (!projectId) return { ok: false, reason: "This chat isn't in a project, so save it as personal memory instead." };
    if (!(await ownsProject(db, ownerId, projectId))) return { ok: false, reason: "That project doesn't exist." };
  }

  if (input.idempotencyKey) {
    const prior = await db
      .select()
      .from(memoryItem)
      .where(and(eq(memoryItem.ownerId, ownerId), eq(memoryItem.idempotencyKey, input.idempotencyKey)))
      .limit(1);
    if (prior[0]) return { ok: true, item: toRecord(prior[0]), duplicate: true };
  }

  // The same statement in the same place is one memory: refresh it instead of adding a copy.
  const same = await db
    .select()
    .from(memoryItem)
    .where(
      and(
        eq(memoryItem.ownerId, ownerId),
        eq(memoryItem.scope, input.scope),
        projectId ? eq(memoryItem.projectId, projectId) : isNull(memoryItem.projectId),
        eq(memoryItem.content, check.content),
      ),
    )
    .limit(1);
  if (same[0]) {
    const [row] = await db
      .update(memoryItem)
      .set({ kind: input.kind, source: input.source, updatedAt: new Date() })
      .where(eq(memoryItem.id, same[0].id))
      .returning();
    return { ok: true, item: toRecord(row!), duplicate: true };
  }

  const [{ n }] = await db.select({ n: count() }).from(memoryItem).where(eq(memoryItem.ownerId, ownerId));
  if ((n ?? 0) >= MEMORY_LIMITS.maxItemsPerUser) {
    return { ok: false, reason: `Memory is full (${MEMORY_LIMITS.maxItemsPerUser} items). Ask the user which memories to forget first.` };
  }

  const [row] = await db
    .insert(memoryItem)
    .values({
      id: `mem_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
      ownerId,
      scope: input.scope,
      projectId,
      kind: input.kind,
      content: check.content,
      source: input.source,
      sourceSessionId: input.sourceSessionId ?? null,
      idempotencyKey: input.idempotencyKey ?? null,
    })
    .onConflictDoNothing()
    .returning();
  if (!row) {
    // A concurrent retry with the same key won the insert.
    const again = await db
      .select()
      .from(memoryItem)
      .where(and(eq(memoryItem.ownerId, ownerId), eq(memoryItem.idempotencyKey, input.idempotencyKey ?? "")))
      .limit(1);
    if (again[0]) return { ok: true, item: toRecord(again[0]), duplicate: true };
    return { ok: false, reason: "Couldn't save that memory. Try again." };
  }
  return { ok: true, item: toRecord(row), duplicate: false };
}

/** Rewrites a memory the owner holds, for corrections. Returns null when there is no such memory. */
export async function updateMemory(
  db: Db,
  ownerId: string,
  id: string,
  patch: { content?: string; kind?: MemoryKind; source?: MemorySource },
): Promise<RememberResult | null> {
  const set: Partial<typeof memoryItem.$inferInsert> = { updatedAt: new Date() };
  if (patch.content !== undefined) {
    const check = checkMemoryContent(patch.content);
    if (!check.ok) return check;
    set.content = check.content;
  }
  if (patch.kind) set.kind = patch.kind;
  if (patch.source) set.source = patch.source;
  const [row] = await db.update(memoryItem).set(set).where(and(eq(memoryItem.id, id), eq(memoryItem.ownerId, ownerId))).returning();
  return row ? { ok: true, item: toRecord(row), duplicate: false } : null;
}

export async function forgetMemory(db: Db, ownerId: string, id: string): Promise<boolean> {
  const rows = await db.delete(memoryItem).where(and(eq(memoryItem.id, id), eq(memoryItem.ownerId, ownerId))).returning({ id: memoryItem.id });
  return rows.length > 0;
}

export async function forgetAllMemories(db: Db, ownerId: string): Promise<number> {
  const rows = await db.delete(memoryItem).where(eq(memoryItem.ownerId, ownerId)).returning({ id: memoryItem.id });
  return rows.length;
}

/** Everything the owner has saved, newest first, for the settings page. */
export async function listMemories(db: Db, ownerId: string): Promise<MemoryRecord[]> {
  const rows = await db.select().from(memoryItem).where(eq(memoryItem.ownerId, ownerId)).orderBy(desc(memoryItem.updatedAt));
  return rows.map(toRecord);
}

/** How many memories apply to a chat, so recall can say when it shows only the newest. */
export async function countApplicable(db: Db, ownerId: string, projectId: string | null): Promise<number> {
  const [{ n }] = await db.select({ n: count() }).from(memoryItem).where(applicable(ownerId, projectId));
  return n ?? 0;
}

function applicable(ownerId: string, projectId: string | null) {
  return projectId
    ? and(eq(memoryItem.ownerId, ownerId), or(eq(memoryItem.scope, "personal"), eq(memoryItem.projectId, projectId)))
    : and(eq(memoryItem.ownerId, ownerId), eq(memoryItem.scope, "personal"));
}

/**
 * Finds the owner's applicable memories that contain every word of `query` (case-insensitive),
 * newest first. Recall only shows the newest items; this reaches the rest.
 */
export async function searchMemories(db: Db, ownerId: string, projectId: string | null, query: string, limit = 20): Promise<MemoryRecord[]> {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[%_\\]/g, ""))
    .filter((w) => w.length > 0)
    .slice(0, 8);
  if (words.length === 0) return [];
  const rows = await db
    .select()
    .from(memoryItem)
    .where(and(applicable(ownerId, projectId), ...words.map((w) => ilike(memoryItem.content, `%${w}%`))))
    .orderBy(desc(memoryItem.updatedAt))
    .limit(Math.min(Math.max(limit, 1), 50));
  return rows.map(toRecord);
}

/** What applies to a chat: the owner's personal memory plus, in a project chat, that project's. */
export async function recallMemories(db: Db, ownerId: string, projectId: string | null): Promise<MemoryRecord[]> {
  const rows = await db.select().from(memoryItem).where(applicable(ownerId, projectId)).orderBy(desc(memoryItem.updatedAt)).limit(MEMORY_LIMITS.maxRecalled);
  return rows.map(toRecord);
}
