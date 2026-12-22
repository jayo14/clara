import { notFound, redirect } from "next/navigation";
import { getArtifact } from "@shared/artifacts/registry";
import { pageContext } from "@/lib/page";
import { surfaceFor } from "@/lib/work-types";

/** Old links to one file open it in its task. */
export default async function ArtifactPage({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  const { user, db } = await pageContext();
  const artifact = await getArtifact(db, user.userId, (await params).id);
  if (!artifact) notFound();
  redirect(`/s/${encodeURIComponent(artifact.sessionId)}?view=${surfaceFor(artifact.format)}&file=${encodeURIComponent(artifact.id)}`);
}
