import { canShowInline, contentDisposition } from "../../../../../../../shared/artifacts/present";
import { getArtifact } from "../../../../../../../shared/artifacts/registry";
import { getDb } from "../../../../../../../shared/db/client";
import { getArtifactStore } from "@/lib/artifacts";
import { currentUser } from "@/lib/server";

/**
 * Streams an artifact to its owner. Bytes sit in private storage, so this ownership check is the
 * only way to reach them. A missing and someone else's artifact both answer 404.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const user = await currentUser();
  if (!user) return new Response("Sign in to download this file.", { status: 401 });
  const { id } = await params;
  const artifact = await getArtifact(await getDb(), user.userId, id);
  if (!artifact) return new Response("Not found.", { status: 404 });
  const stream = await (await getArtifactStore()).get(artifact.storageKey);
  if (!stream) return new Response("The file is no longer in storage.", { status: 410 });

  const inline = new URL(request.url).searchParams.get("inline") === "1" && canShowInline(artifact.format);
  return new Response(stream, {
    headers: {
      // Text shown inline is always plain text, never HTML the browser would run.
      "Content-Type": inline && artifact.format !== "pdf" ? "text/plain; charset=utf-8" : artifact.mediaType,
      "Content-Length": String(artifact.size),
      "Content-Disposition": contentDisposition(artifact.name, inline),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // Browsers refuse to run their PDF viewer in a sandboxed document, so PDFs only get framing rules.
      "Content-Security-Policy":
        inline && artifact.format === "pdf" ? "frame-ancestors 'self'" : "sandbox; default-src 'none'; frame-ancestors 'self'",
      ETag: `"${artifact.sha256}"`,
    },
  });
}
