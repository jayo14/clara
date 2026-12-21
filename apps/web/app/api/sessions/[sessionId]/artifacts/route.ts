import { listArtifacts } from "../../../../../../../shared/artifacts/registry";
import { getDb } from "../../../../../../../shared/db/client";
import { toView } from "@/lib/artifacts";
import { currentUser } from "@/lib/server";

/** The latest version of each file delivered in one of the person's own chats. */
export async function GET(_request: Request, { params }: { params: Promise<{ sessionId: string }> }): Promise<Response> {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { sessionId } = await params;
  const rows = await listArtifacts(await getDb(), user.userId, { sessionId, latestOnly: true });
  return Response.json({ artifacts: await Promise.all(rows.map(toView)) }, { headers: { "Cache-Control": "private, no-store" } });
}
