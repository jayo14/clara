import { defineTool } from "eve/tools";
import { z } from "zod";
import { webUserId } from "../lib/principal";
import { rootSessionId } from "../lib/artifacts";

export default defineTool({
  description:
    "Tell the user something when they aren't in the chat: it goes to their Inbox in Clara, and to their phone if they set that up. Use it at the end of work that ran on its own, once, for the one thing they should know. Don't use it while they are talking to you.",
  inputSchema: z.object({
    kind: z.enum(["update", "needs_you", "problem"]).describe("needs_you when they have to do or decide something."),
    title: z.string().min(3).max(120).describe("The point itself, such as 'Ada needs the contract signed by 3 pm'. Shown on their lock screen: no secrets or private details."),
    body: z.string().max(600).optional().describe("One or two sentences: what you found and what you got ready."),
  }),
  async execute(input, ctx) {
    const ownerId = webUserId(ctx.session.auth.current);
    if (!ownerId || !process.env.DATABASE_URL) return { ok: false as const, error: "There is nobody signed in to notify." };
    const [{ getDb }, { tell }] = await Promise.all([import("../../shared/db/client"), import("../../shared/notifications")]);
    const item = await tell(await getDb(), ownerId, rootSessionId(ctx), input);
    return item ? { ok: true as const } : { ok: true as const, note: "They were already told this today, so it wasn't sent again." };
  },
});
