import { getArtifact } from "@shared/artifacts/registry";
import { getDb } from "@shared/db/client";
import { serveArtifact } from "@/lib/serve-artifact";
import { currentUser } from "@/lib/server";

/**
 * Streams an artifact to its owner. Bytes sit in private storage, so this ownership check is the
 * way to reach them. A missing and someone else's artifact both answer 404.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const user = await currentUser();
  if (!user) return new Response("Sign in to download this file.", { status: 401 });
  const { id } = await params;
  const artifact = await getArtifact(await getDb(), user.userId, id);
  return artifact ? serveArtifact(request, artifact) : new Response("Not found.", { status: 404 });
}
