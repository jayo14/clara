import { answerIfNew, person } from "@/lib/api";
import { loadWork } from "@/lib/work";

/** Runs, files, changes and the plan behind one of the person's own tasks. */
export async function GET(request: Request, { params }: { params: Promise<{ sessionId: string }> }): Promise<Response> {
  const me = await person();
  if (me instanceof Response) return me;
  return answerIfNew(request, await loadWork(me.db, me.userId, (await params).sessionId));
}
