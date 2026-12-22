import { createShare, revokeShares, SHARE_DAYS } from "@shared/share";
import { z } from "zod";
import { answer, jsonBody, person, refuse } from "@/lib/api";

const Target = z.object({ kind: z.enum(["artifact", "design"]), targetId: z.string().min(1).max(200) });

/** Makes a link that lets anyone view one file or canvas until it expires. */
export async function POST(request: Request): Promise<Response> {
  const me = await person();
  if (me instanceof Response) return me;
  const target = Target.safeParse(await jsonBody(request));
  if (!target.success) return refuse(400, "Nothing to share.");
  const share = await createShare(me.db, me.userId, target.data.kind, target.data.targetId);
  if (!share) return refuse(404, "Nothing to share.");
  return answer({ path: `/share/${share.token}`, days: SHARE_DAYS }, 201);
}

/** Turns off every link to it. */
export async function DELETE(request: Request): Promise<Response> {
  const me = await person();
  if (me instanceof Response) return me;
  const target = Target.safeParse(await jsonBody(request));
  if (!target.success) return refuse(400, "Nothing to turn off.");
  await revokeShares(me.db, me.userId, target.data.kind, target.data.targetId);
  return answer({ ok: true });
}
