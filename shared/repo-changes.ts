import { and, desc, eq } from "drizzle-orm";
import type { Db } from "./db/client";
import { type ChangedFile, repoChange } from "./db/schema";

/** The code a task changed, kept so the person can read the diff before anything is pushed. */

export type { ChangedFile };
export type RepoChange = typeof repoChange.$inferSelect;

export interface RepoSnapshot {
  repo: string;
  branch: string;
  base: string;
  head: string;
  files: ChangedFile[];
  commits: { sha: string; message: string }[];
}

const MAX_FILES = 100;
const MAX_PATCH = 30_000;
const MAX_TOTAL = 400_000;

/** Reads `git diff` output into one entry per file. Hunks only; oversized patches are left out. */
export function parseDiff(diff: string): ChangedFile[] {
  const files: ChangedFile[] = [];
  let total = 0;
  for (const chunk of diff.split(/^(?=diff --git )/m)) {
    if (!chunk.startsWith("diff --git ")) continue;
    if (files.length >= MAX_FILES) break;
    const at = chunk.search(/^@@ /m);
    const head = at === -1 ? chunk : chunk.slice(0, at);
    const path =
      head.match(/^\+\+\+ b\/(.*?)\t?$/m)?.[1] ??
      head.match(/^rename to (.*)$/m)?.[1] ??
      head.match(/^--- a\/(.*?)\t?$/m)?.[1] ??
      head.match(/^diff --git a\/.* b\/(.*)$/m)?.[1];
    if (!path) continue;
    const hunks = at === -1 ? "" : chunk.slice(at).replace(/\n$/, "");
    const lines = hunks.split("\n");
    const additions = lines.filter((l) => l.startsWith("+")).length;
    const deletions = lines.filter((l) => l.startsWith("-")).length;
    const fits = hunks.length > 0 && hunks.length <= MAX_PATCH && total + hunks.length <= MAX_TOTAL;
    if (fits) total += hunks.length;
    files.push({ path, additions, deletions, patch: fits ? hunks : null });
  }
  return files;
}

export async function saveRepoChange(db: Db, ownerId: string, sessionId: string, snapshot: RepoSnapshot): Promise<void> {
  await db
    .insert(repoChange)
    .values({ ownerId, sessionId, ...snapshot })
    .onConflictDoUpdate({
      target: [repoChange.sessionId, repoChange.repo],
      set: { ...snapshot, updatedAt: new Date() },
      setWhere: eq(repoChange.ownerId, ownerId),
    });
}

export async function markRepoChange(db: Db, ownerId: string, sessionId: string, repo: string, patch: { pushedHead?: string; pullUrl?: string }): Promise<void> {
  await db
    .update(repoChange)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(repoChange.ownerId, ownerId), eq(repoChange.sessionId, sessionId), eq(repoChange.repo, repo)));
}

export async function repoChanges(db: Db, ownerId: string, sessionId: string): Promise<RepoChange[]> {
  return db
    .select()
    .from(repoChange)
    .where(and(eq(repoChange.ownerId, ownerId), eq(repoChange.sessionId, sessionId)))
    .orderBy(desc(repoChange.updatedAt));
}

/** Every repository change of the person's, across tasks, newest first. */
export async function allRepoChanges(db: Db, ownerId: string, limit = 100): Promise<RepoChange[]> {
  return db.select().from(repoChange).where(eq(repoChange.ownerId, ownerId)).orderBy(desc(repoChange.updatedAt)).limit(limit);
}
