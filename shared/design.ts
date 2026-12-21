import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db/client";
import { type DesignItemData, designItem } from "./db/schema";

/**
 * A task's design canvas. Clara draws frames as self-contained HTML; the person drags, resizes and
 * comments. Frame HTML is untrusted: it is only ever shown in a sandboxed frame without scripts.
 */

export type { DesignItemData };
export interface DesignItem {
  id: string;
  data: DesignItemData;
}

export const MAX_FRAMES = 40;
export const MAX_ITEMS = 400;
export const MAX_FRAME_HTML = 200_000;

const position = z.number().finite().min(-20_000).max(20_000);
const side = z.number().finite().min(40).max(4_000);

export const FrameSchema = z.object({
  name: z.string().trim().min(1).max(60),
  x: position,
  y: position,
  width: side,
  height: side,
  html: z.string().max(MAX_FRAME_HTML),
});

/** What the person can do on the canvas from the browser. */
export const CanvasEditSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("move"), id: z.string().max(40), x: position, y: position }),
  z.object({ type: z.literal("resize"), id: z.string().max(40), x: position, y: position, width: side, height: side }),
  z.object({ type: z.literal("frame"), name: z.string().trim().min(1).max(60), x: position, y: position, width: side, height: side }),
  z.object({ type: z.literal("note"), x: position, y: position, text: z.string().trim().min(1).max(500) }),
  z.object({ type: z.literal("comment"), frameId: z.string().max(40).nullable(), x: position, y: position, text: z.string().trim().min(1).max(1000), replyTo: z.string().max(40).nullable().default(null) }),
  z.object({ type: z.literal("remove"), id: z.string().max(40) }),
]);
export type CanvasEdit = z.infer<typeof CanvasEditSchema>;

const own = (ownerId: string, sessionId: string) => and(eq(designItem.ownerId, ownerId), eq(designItem.sessionId, sessionId));

export async function listDesign(db: Db, ownerId: string, sessionId: string): Promise<DesignItem[]> {
  return db.select({ id: designItem.id, data: designItem.data }).from(designItem).where(own(ownerId, sessionId)).orderBy(asc(designItem.createdAt), asc(designItem.id));
}

export async function addDesignItem(db: Db, ownerId: string, sessionId: string, data: DesignItemData): Promise<DesignItem> {
  const items = await listDesign(db, ownerId, sessionId);
  if (items.length >= MAX_ITEMS) throw new Error("The canvas is full. Remove something first.");
  if (data.kind === "frame" && items.filter((i) => i.data.kind === "frame").length >= MAX_FRAMES) throw new Error(`The canvas holds up to ${MAX_FRAMES} frames.`);
  const { nanoid } = await import("nanoid");
  const id = nanoid(10);
  await db.insert(designItem).values({ id, ownerId, sessionId, data });
  return { id, data };
}

/** Changes one item in place. Returns null when it isn't on this person's canvas. */
export async function patchDesignItem(db: Db, ownerId: string, sessionId: string, id: string, patch: Partial<Omit<Extract<DesignItemData, { kind: "frame" }>, "kind">>): Promise<DesignItem | null> {
  const [row] = await db.select().from(designItem).where(and(own(ownerId, sessionId), eq(designItem.id, id)));
  if (!row) return null;
  const allowed = row.data.kind === "frame" ? patch : { ...(patch.x === undefined ? {} : { x: patch.x }), ...(patch.y === undefined ? {} : { y: patch.y }) };
  const data = { ...row.data, ...allowed } as DesignItemData;
  await db.update(designItem).set({ data, updatedAt: new Date() }).where(eq(designItem.id, id));
  return { id, data };
}

/** Removes an item; a frame takes its comments with it, a comment its replies. */
export async function removeDesignItem(db: Db, ownerId: string, sessionId: string, id: string): Promise<boolean> {
  const items = await listDesign(db, ownerId, sessionId);
  if (!items.some((i) => i.id === id)) return false;
  for (const item of items) {
    if (item.id === id || (item.data.kind === "comment" && (item.data.frameId === id || item.data.replyTo === id))) {
      await db.delete(designItem).where(and(own(ownerId, sessionId), eq(designItem.id, item.id)));
    }
  }
  return true;
}

export async function applyCanvasEdit(db: Db, ownerId: string, sessionId: string, edit: CanvasEdit): Promise<DesignItem | null> {
  switch (edit.type) {
    case "move":
      return patchDesignItem(db, ownerId, sessionId, edit.id, { x: edit.x, y: edit.y });
    case "resize":
      return patchDesignItem(db, ownerId, sessionId, edit.id, { x: edit.x, y: edit.y, width: edit.width, height: edit.height });
    case "frame":
      return addDesignItem(db, ownerId, sessionId, { kind: "frame", name: edit.name, x: edit.x, y: edit.y, width: edit.width, height: edit.height, html: "" });
    case "note":
      return addDesignItem(db, ownerId, sessionId, { kind: "note", x: edit.x, y: edit.y, text: edit.text });
    case "comment":
      return addDesignItem(db, ownerId, sessionId, { kind: "comment", frameId: edit.frameId, x: edit.x, y: edit.y, text: edit.text, author: "user", replyTo: edit.replyTo });
    case "remove":
      await removeDesignItem(db, ownerId, sessionId, edit.id);
      return null;
  }
}
