import { getComputer } from "@shared/computer";
import { answer, person, refuse } from "@/lib/api";
import { computerView } from "@/lib/work";

/** Clara's browser as it looks now. The frame is only sent when it is newer than `since`. */
export async function GET(request: Request, { params }: { params: Promise<{ sessionId: string }> }): Promise<Response> {
  const me = await person();
  if (me instanceof Response) return me;
  const computer = await getComputer(me.db, me.userId, (await params).sessionId);
  if (!computer) return refuse(404, "Clara hasn't opened her computer in this task.");
  const view = computerView(computer);
  const seen = new URL(request.url).searchParams.get("since") === view.frameAt;
  return answer({ ...view, frame: seen ? null : computer.frame });
}
