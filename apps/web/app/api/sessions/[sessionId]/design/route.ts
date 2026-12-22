import { applyCanvasEdit, CanvasEditSchema } from "@shared/design";
import { taskFor } from "@shared/tasks";
import { answerIfNew, answer, jsonBody, person, refuse } from "@/lib/api";
import { loadCanvas } from "@/lib/work";

type Params = { params: Promise<{ sessionId: string }> };

export async function GET(request: Request, { params }: Params): Promise<Response> {
  const me = await person();
  if (me instanceof Response) return me;
  return answerIfNew(request, await loadCanvas(me.db, me.userId, (await params).sessionId));
}

/** One change the person made on their canvas; answers with the canvas as it now stands. */
export async function POST(request: Request, { params }: Params): Promise<Response> {
  const me = await person();
  if (me instanceof Response) return me;
  const { sessionId } = await params;
  const edit = CanvasEditSchema.safeParse(await jsonBody(request));
  if (!edit.success) return refuse(400, "That change can't be made.");
  if (!(await taskFor(me.db, me.userId, sessionId))) return refuse(404, "No such task.");
  try {
    await applyCanvasEdit(me.db, me.userId, sessionId, edit.data);
  } catch (error) {
    return refuse(409, error instanceof Error ? error.message : "The canvas didn't change.");
  }
  return answer(await loadCanvas(me.db, me.userId, sessionId));
}
