import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Db } from "./db/client";
import { artifact, chat, shareLink } from "./db/schema";

/**
 * Links a person makes to let others view one file or one canvas. Anyone with the link can open it
 * until it expires or the person turns it off. Only a hash is stored, so the table can't reveal links.
 */

export type ShareKind = "artifact" | "design";
export const SHARE_DAYS = 7;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createShare(db: Db, ownerId: string, kind: ShareKind, targetId: string, now = new Date()): Promise<{ token: string; expiresAt: Date } | null> {
  const owned =
    kind === "artifact"
      ? await db.select({ id: artifact.id }).from(artifact).where(and(eq(artifact.id, targetId), eq(artifact.ownerId, ownerId)))
      : await db.select({ id: chat.sessionId }).from(chat).where(and(eq(chat.sessionId, targetId), eq(chat.ownerId, ownerId)));
  if (owned.length === 0) return null;
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(now.getTime() + SHARE_DAYS * 24 * 60 * 60_000);
  await db.insert(shareLink).values({ tokenHash: hash(token), ownerId, kind, targetId, expiresAt });
  return { token, expiresAt };
}

/** Turns off every link to one thing. */
export async function revokeShares(db: Db, ownerId: string, kind: ShareKind, targetId: string): Promise<void> {
  await db.delete(shareLink).where(and(eq(shareLink.ownerId, ownerId), eq(shareLink.kind, kind), eq(shareLink.targetId, targetId)));
}

export async function openShare(db: Db, token: string, now = new Date()): Promise<{ ownerId: string; kind: ShareKind; targetId: string } | null> {
  const [row] = await db.select().from(shareLink).where(and(eq(shareLink.tokenHash, hash(token)), gt(shareLink.expiresAt, now)));
  return row ? { ownerId: row.ownerId, kind: row.kind, targetId: row.targetId } : null;
}
