import { getArtifact } from "@shared/artifacts/registry";
import { getDb } from "@shared/db/client";
import { openShare } from "@shared/share";
import { serveArtifact } from "@/lib/serve-artifact";

/** The one file a share link was made for, while the link works. */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const db = await getDb();
  const share = await openShare(db, (await params).token);
  const artifact = share?.kind === "artifact" ? await getArtifact(db, share.ownerId, share.targetId) : undefined;
  return artifact ? serveArtifact(request, artifact) : new Response("This link doesn't work any more.", { status: 404 });
}
