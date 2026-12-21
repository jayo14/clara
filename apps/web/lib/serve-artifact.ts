import "server-only";
import { canShowInline, contentDisposition } from "@shared/artifacts/present";
import type { ArtifactRecord } from "@shared/artifacts/registry";
import { getArtifactStore } from "./artifacts";

/** Streams one artifact. The caller has already decided this request may have it. */
export async function serveArtifact(request: Request, artifact: ArtifactRecord): Promise<Response> {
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
      "Referrer-Policy": "no-referrer",
      // Browsers refuse to run their PDF viewer in a sandboxed document, so PDFs only get framing rules.
      "Content-Security-Policy":
        inline && artifact.format === "pdf" ? "frame-ancestors 'self'" : "sandbox; default-src 'none'; frame-ancestors 'self'",
      ETag: `"${artifact.sha256}"`,
    },
  });
}
