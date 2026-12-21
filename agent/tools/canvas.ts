import { defineTool } from "eve/tools";
import { z } from "zod";
import { FrameSchema } from "../../shared/design";
import { artifactOwner, rootSessionId } from "../lib/artifacts";

/** The Design view's canvas. Flat fields keep the input easy for every model provider. */
export default defineTool({
  description:
    "Draw on the task's design canvas, which the user sees live in the Design view and can drag, resize and comment on. `list` returns every frame, note and comment (add `id` for one frame's HTML). `draw` adds a frame, or redraws one when you pass its `id`; `html` is a complete, self-contained page (inline CSS, no scripts, no external files). `move` changes position or size. `note` pins a sticky note. `reply` answers a comment. `remove` deletes an item.",
  inputSchema: z.object({
    action: z.enum(["list", "draw", "move", "note", "reply", "remove"]),
    id: z.string().max(40).optional().describe("The frame to redraw or move, the comment to answer, or the item to remove."),
    name: z.string().max(60).optional().describe("A new frame's name, such as Home."),
    html: z.string().max(200_000).optional(),
    x: z.number().optional().describe("Canvas position. Leave about 80 between frames."),
    y: z.number().optional(),
    width: z.number().optional().describe("The frame's real width in pixels, such as 1440 or 390."),
    height: z.number().optional(),
    text: z.string().max(1000).optional().describe("A note's or reply's text."),
  }),
  async execute(input, ctx) {
    const ownerId = artifactOwner(ctx);
    if (!ownerId) return { ok: false, error: "The canvas needs a signed-in user." };
    const sessionId = rootSessionId(ctx);
    const [{ getDb }, design] = await Promise.all([import("../../shared/db/client"), import("../../shared/design")]);
    const db = await getDb();
    const items = await design.listDesign(db, ownerId, sessionId);
    const target = items.find((i) => i.id === input.id);
    const missing = { ok: false, error: "That isn't on the canvas. List it to see what is." };
    try {
      switch (input.action) {
        case "list":
          if (input.id) return target ? { ok: true, item: target } : missing;
          return { ok: true, items: items.map(({ id, data }) => (data.kind === "frame" ? { id, ...data, html: `${data.html.length} characters` } : { id, ...data })) };
        case "draw": {
          if (input.id) {
            if (target?.data.kind !== "frame") return missing;
            const frame = FrameSchema.parse({ ...target.data, ...defined({ name: input.name, html: input.html, x: input.x, y: input.y, width: input.width, height: input.height }) });
            await design.patchDesignItem(db, ownerId, sessionId, input.id, frame);
            return { ok: true, id: input.id, name: frame.name };
          }
          const right = Math.max(0, ...items.flatMap(({ data }) => (data.kind === "frame" ? [data.x + data.width + 80] : [])));
          const frame = FrameSchema.parse({ name: input.name, html: input.html ?? "", x: input.x ?? right, y: input.y ?? 0, width: input.width ?? 1440, height: input.height ?? 900 });
          const { id } = await design.addDesignItem(db, ownerId, sessionId, { kind: "frame", ...frame });
          return { ok: true, id, name: frame.name };
        }
        case "move": {
          if (!input.id || !target) return missing;
          await design.patchDesignItem(db, ownerId, sessionId, input.id, defined({ x: input.x, y: input.y, width: input.width, height: input.height }));
          return { ok: true, id: input.id };
        }
        case "note": {
          if (!input.text) return { ok: false, error: "Give the note's text." };
          const { id } = await design.addDesignItem(db, ownerId, sessionId, { kind: "note", x: input.x ?? 0, y: input.y ?? 0, text: input.text });
          return { ok: true, id };
        }
        case "reply": {
          if (target?.data.kind !== "comment" || !input.text) return missing;
          const { frameId, x, y, replyTo } = target.data;
          const { id } = await design.addDesignItem(db, ownerId, sessionId, { kind: "comment", frameId, x, y, text: input.text, author: "clara", replyTo: replyTo ?? target.id });
          return { ok: true, id };
        }
        case "remove":
          return input.id && (await design.removeDesignItem(db, ownerId, sessionId, input.id)) ? { ok: true } : missing;
      }
    } catch (error) {
      return { ok: false, error: error instanceof z.ZodError ? z.prettifyError(error) : error instanceof Error ? error.message : "The canvas didn't change." };
    }
  },
});

/** Drops fields the model left out, so they don't overwrite what is there. */
function defined<T extends Record<string, unknown>>(fields: T): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as { [K in keyof T]?: Exclude<T[K], undefined> };
}
