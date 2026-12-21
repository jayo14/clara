import { DownloadIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FORMATS } from "../../../../../shared/artifacts/formats";
import { describeInspection, formatBytes } from "../../../../../shared/artifacts/present";
import { artifactVersions, getArtifact } from "../../../../../shared/artifacts/registry";
import { getDb } from "../../../../../shared/db/client";
import { AppNav } from "@/app/_components/app-nav";
import { ArtifactIcon } from "@/app/_components/artifact-icon";
import { ArtifactPreview } from "@/app/_components/artifact-preview";
import { requireUser } from "@/lib/server";

export const metadata = { title: "File · Clara" };

export default async function ArtifactPage({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const db = await getDb();
  const artifact = await getArtifact(db, user.userId, id);
  if (!artifact) notFound();
  const versions = await artifactVersions(db, artifact);
  const label = FORMATS[artifact.format as keyof typeof FORMATS]?.label ?? artifact.format.toUpperCase();

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 pt-20 pb-16">
      <AppNav />
      <header className="flex flex-wrap items-start gap-4">
        <ArtifactIcon className="mt-1 size-7" format={artifact.format} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-semibold text-2xl">{artifact.name}</h1>
          <p className="text-muted-foreground text-sm">
            {label} · {describeInspection(artifact.inspection)} · {formatBytes(artifact.size)} · version {artifact.version} ·{" "}
            <Link className="underline underline-offset-4" href={`/s/${encodeURIComponent(artifact.sessionId)}`}>
              open chat
            </Link>
          </p>
        </div>
        <a
          className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground text-sm hover:bg-primary/90"
          download={artifact.name}
          href={`/api/artifacts/${encodeURIComponent(artifact.id)}/download`}
        >
          <DownloadIcon className="size-4" /> Download
        </a>
      </header>

      {artifact.warnings.length > 0 ? (
        <div className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900 text-sm dark:bg-amber-950/40 dark:text-amber-200">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
          <ul className="space-y-1">
            {artifact.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <ArtifactPreview id={artifact.id} inspection={artifact.inspection} />

      {versions.length > 1 ? (
        <section className="space-y-2">
          <h2 className="font-medium text-sm">Versions</h2>
          <ul className="divide-y rounded-lg border text-sm">
            {versions.map((v) => (
              <li className="flex items-center justify-between px-4 py-2" key={v.id}>
                <Link className={v.id === artifact.id ? "font-medium" : "hover:underline"} href={`/artifacts/${v.id}`}>
                  Version {v.version}
                  {v.id === artifact.id ? " (viewing)" : ""}
                </Link>
                <span className="text-muted-foreground text-xs">
                  {formatBytes(v.size)} · {v.createdAt.toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
