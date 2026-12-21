import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "./db/client";
import { chat, project } from "./db/schema";

/**
 * Projects group a person's related chats (PRODUCT_SPEC §10, project scope). A project's
 * instructions and project memory apply to every chat in it. Every query is filtered by owner.
 */

export const PROJECT_LIMITS = { maxNameChars: 80, maxInstructionsChars: 4000, maxProjectsPerUser: 50 } as const;

export interface ProjectSummary {
  id: string;
  name: string;
  instructions: string;
  updatedAt: string;
}

export type ProjectResult = { ok: true; project: ProjectSummary } | { ok: false; reason: string };

function summary(r: typeof project.$inferSelect): ProjectSummary {
  return { id: r.id, name: r.name, instructions: r.instructions, updatedAt: r.updatedAt.toISOString() };
}

export function checkProjectFields(input: { name?: string; instructions?: string }): { ok: true; name?: string; instructions?: string } | { ok: false; reason: string } {
  const out: { name?: string; instructions?: string } = {};
  if (input.name !== undefined) {
    const name = input.name.replace(/\s+/g, " ").trim();
    if (!name) return { ok: false, reason: "Give the project a name." };
    if (name.length > PROJECT_LIMITS.maxNameChars) return { ok: false, reason: `Keep the name under ${PROJECT_LIMITS.maxNameChars} characters.` };
    out.name = name;
  }
  if (input.instructions !== undefined) {
    const instructions = input.instructions.trim();
    if (instructions.length > PROJECT_LIMITS.maxInstructionsChars) {
      return { ok: false, reason: `Keep project instructions under ${PROJECT_LIMITS.maxInstructionsChars} characters.` };
    }
    out.instructions = instructions;
  }
  return { ok: true, ...out };
}

export async function createProject(db: Db, ownerId: string, input: { name: string; instructions?: string }): Promise<ProjectResult> {
  const fields = checkProjectFields({ name: input.name, instructions: input.instructions ?? "" });
  if (!fields.ok) return fields;
  const existing = await db.select({ id: project.id }).from(project).where(eq(project.ownerId, ownerId));
  if (existing.length >= PROJECT_LIMITS.maxProjectsPerUser) return { ok: false, reason: "You've reached the project limit. Delete one first." };
  const [row] = await db
    .insert(project)
    .values({ id: `prj_${randomUUID().replace(/-/g, "").slice(0, 16)}`, ownerId, name: fields.name!, instructions: fields.instructions ?? "" })
    .returning();
  return { ok: true, project: summary(row!) };
}

export async function updateProject(db: Db, ownerId: string, id: string, input: { name?: string; instructions?: string }): Promise<ProjectResult> {
  const fields = checkProjectFields(input);
  if (!fields.ok) return fields;
  const { ok: _ok, ...set } = fields;
  const [row] = await db
    .update(project)
    .set({ ...set, updatedAt: new Date() })
    .where(and(eq(project.id, id), eq(project.ownerId, ownerId)))
    .returning();
  return row ? { ok: true, project: summary(row) } : { ok: false, reason: "That project doesn't exist." };
}

/** Deletes the project and its project memory; its chats stay, outside any project. */
export async function deleteProject(db: Db, ownerId: string, id: string): Promise<boolean> {
  const rows = await db.delete(project).where(and(eq(project.id, id), eq(project.ownerId, ownerId))).returning({ id: project.id });
  return rows.length > 0;
}

export async function listProjects(db: Db, ownerId: string): Promise<ProjectSummary[]> {
  const rows = await db.select().from(project).where(eq(project.ownerId, ownerId)).orderBy(desc(project.updatedAt));
  return rows.map(summary);
}

export async function getProject(db: Db, ownerId: string, id: string): Promise<ProjectSummary | null> {
  const rows = await db.select().from(project).where(and(eq(project.id, id), eq(project.ownerId, ownerId))).limit(1);
  return rows[0] ? summary(rows[0]) : null;
}

/** Moves one of the owner's chats into one of their projects, or out of any project with null. */
export async function assignChat(db: Db, ownerId: string, sessionId: string, projectId: string | null): Promise<boolean> {
  if (projectId && !(await getProject(db, ownerId, projectId))) return false;
  const rows = await db
    .update(chat)
    .set({ projectId })
    .where(and(eq(chat.sessionId, sessionId), eq(chat.ownerId, ownerId)))
    .returning({ id: chat.sessionId });
  return rows.length > 0;
}

/** The project of one of the owner's chats, or null. */
export async function projectForChat(db: Db, ownerId: string, sessionId: string): Promise<ProjectSummary | null> {
  const rows = await db
    .select({ p: project })
    .from(chat)
    .innerJoin(project, eq(chat.projectId, project.id))
    .where(and(eq(chat.sessionId, sessionId), eq(chat.ownerId, ownerId), eq(project.ownerId, ownerId)))
    .limit(1);
  return rows[0] ? summary(rows[0].p) : null;
}
