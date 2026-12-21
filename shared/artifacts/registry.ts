import { createHash } from "node:crypto";
import { and, desc, eq, gte } from "drizzle-orm";
import type { Db } from "../db/client";
import { artifact } from "../db/schema";
import { safeArtifactName } from "./formats";
import { type Inspection, type InspectionResult, inspectArtifact } from "./inspect";
import type { ArtifactBytesStore } from "./store";

/*
 * The artifact registry: every delivered file is inspected by trusted code, stored, and recorded
 * with a version. Publishing the same bytes under the same name again returns the existing
 * version, so a retried tool call never creates duplicates.
 */

export interface ArtifactRecord {
  id: string;
  ownerId: string | null;
  sessionId: string;
  name: string;
  format: string;
  mediaType: string;
  size: number;
  sha256: string;
  version: number;
  storage: string;
  storageKey: string;
  inspection: Inspection;
  warnings: string[];
  sourcePath: string | null;
  createdAt: Date;
}

export interface PublishInput {
  ownerId: string | null;
  sessionId: string;
  name: string;
  bytes: Uint8Array;
  sourcePath?: string;
}

export interface PublishResult {
  artifact: ArtifactRecord;
  /** False when identical bytes were already published under this name. */
  created: boolean;
}

function toRecord(row: typeof artifact.$inferSelect): ArtifactRecord {
  return { ...row, inspection: row.inspection as Inspection, warnings: row.warnings ?? [] };
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function storageKeyFor(ownerId: string | null, sessionId: string, id: string, name: string): string {
  const seg = (s: string) => encodeURIComponent(s).replace(/%20/g, "+");
  return `artifacts/${seg(ownerId ?? "local")}/${seg(sessionId)}/${id}/${seg(name)}`;
}

export async function publishArtifact(db: Db, store: ArtifactBytesStore, input: PublishInput): Promise<PublishResult> {
  const name = safeArtifactName(input.name);
  if (!name) throw new Error("The artifact needs a file name.");
  // Throws ArtifactRejected for anything that isn't a real file of its type.
  const inspected: InspectionResult = await inspectArtifact(name, input.bytes);
  const sha256 = sha256Hex(input.bytes);

  const [other] = await db
    .select({ ownerId: artifact.ownerId })
    .from(artifact)
    .where(eq(artifact.sessionId, input.sessionId))
    .limit(1);
  if (other && other.ownerId !== input.ownerId) throw new Error("This session's artifacts belong to someone else.");

  for (let attempt = 0; attempt < 3; attempt++) {
    const [latest] = await db
      .select()
      .from(artifact)
      .where(and(eq(artifact.sessionId, input.sessionId), eq(artifact.name, name)))
      .orderBy(desc(artifact.version))
      .limit(1);
    if (latest && latest.sha256 === sha256) return { artifact: toRecord(latest), created: false };

    const { nanoid } = await import("nanoid");
    const id = nanoid(16);
    const storageKey = storageKeyFor(input.ownerId, input.sessionId, id, name);
    await store.put(storageKey, input.bytes, inspected.mediaType);
    try {
      const [row] = await db
        .insert(artifact)
        .values({
          id,
          ownerId: input.ownerId,
          sessionId: input.sessionId,
          name,
          format: inspected.format,
          mediaType: inspected.mediaType,
          size: inspected.size,
          sha256,
          version: (latest?.version ?? 0) + 1,
          storage: store.kind,
          storageKey,
          inspection: inspected.inspection,
          warnings: inspected.warnings,
          sourcePath: input.sourcePath ?? null,
        })
        .returning();
      if (!row) throw new Error("The artifact row was not written.");
      return { artifact: toRecord(row), created: true };
    } catch (e) {
      // Another publish of this name won the version number: drop our bytes and try again.
      await store.delete(storageKey).catch(() => {});
      if (!isUniqueViolation(e) || attempt === 2) throw e;
    }
  }
  throw new Error("Could not publish the artifact.");
}

function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === "23505" || err?.cause?.code === "23505";
}

/** The owner's artifacts, newest first; optionally one session's, latest version of each name only. */
export async function listArtifacts(
  db: Db,
  ownerId: string,
  opts: { sessionId?: string; latestOnly?: boolean; limit?: number } = {},
): Promise<ArtifactRecord[]> {
  const where = opts.sessionId
    ? and(eq(artifact.ownerId, ownerId), eq(artifact.sessionId, opts.sessionId))
    : eq(artifact.ownerId, ownerId);
  const rows = (await db.select().from(artifact).where(where).orderBy(desc(artifact.createdAt), desc(artifact.version)).limit(opts.limit ?? 200)).map(toRecord);
  if (!opts.latestOnly) return rows;
  const seen = new Set<string>();
  return rows.filter((r) => {
    const k = `${r.sessionId}\u0000${r.name}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** One artifact, only if it belongs to this owner. A missing and a foreign artifact look the same. */
export async function getArtifact(db: Db, ownerId: string, id: string): Promise<ArtifactRecord | undefined> {
  const [row] = await db.select().from(artifact).where(and(eq(artifact.id, id), eq(artifact.ownerId, ownerId))).limit(1);
  return row ? toRecord(row) : undefined;
}

/** All versions of the artifact's name in its session, newest first. */
export async function artifactVersions(db: Db, a: ArtifactRecord): Promise<ArtifactRecord[]> {
  if (!a.ownerId) return [a];
  const rows = await db
    .select()
    .from(artifact)
    .where(and(eq(artifact.ownerId, a.ownerId), eq(artifact.sessionId, a.sessionId), eq(artifact.name, a.name)))
    .orderBy(desc(artifact.version));
  return rows.map(toRecord);
}

/**
 * Everything published in a conversation since a moment, for the agent runtime (which already
 * runs inside the session, so no owner filter). Used to check what specialists say they delivered.
 */
export async function artifactsForSession(db: Db, sessionId: string, since: Date): Promise<ArtifactRecord[]> {
  const rows = await db
    .select()
    .from(artifact)
    .where(and(eq(artifact.sessionId, sessionId), gte(artifact.createdAt, since)))
    .orderBy(desc(artifact.createdAt));
  return rows.map(toRecord);
}
