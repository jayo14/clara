"use client";

import { DownloadIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArtifactIcon } from "./artifact-icon";

export interface ArtifactCardData {
  id: string;
  name: string;
  format: string;
  version: number;
  summary?: string;
  warnings?: string[];
}

/** One delivered file: open its preview or download it. */
export function ArtifactCard({ artifact }: { readonly artifact: ArtifactCardData }) {
  return (
    <div className="flex w-full items-center gap-3 rounded-lg border bg-card px-4 py-3 text-sm">
      <ArtifactIcon format={artifact.format} />
      <Link className="min-w-0 flex-1 hover:underline" href={`/artifacts/${encodeURIComponent(artifact.id)}`}>
        <span className="block truncate font-medium">{artifact.name}</span>
        <span className="block text-muted-foreground text-xs">
          {[artifact.summary, artifact.version > 1 ? `version ${artifact.version}` : ""].filter(Boolean).join(" · ") || "Open preview"}
        </span>
      </Link>
      {artifact.warnings?.length ? (
        <span className="text-amber-600" title={artifact.warnings.join("\n")}>
          <TriangleAlertIcon aria-label="Has warnings" className="size-4" />
        </span>
      ) : null}
      <a
        aria-label={`Download ${artifact.name}`}
        className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
        download={artifact.name}
        href={`/api/artifacts/${encodeURIComponent(artifact.id)}/download`}
      >
        <DownloadIcon className="size-4" />
      </a>
    </div>
  );
}

/** Reads a publish_artifact call's output into a card, or null while it runs or when it failed. */
export function artifactFromOutput(output: unknown): ArtifactCardData | null {
  if (!output || typeof output !== "object") return null;
  const o = output as Record<string, unknown>;
  if (o.ok !== true || typeof o.artifactId !== "string" || typeof o.name !== "string") return null;
  return {
    id: o.artifactId,
    name: o.name,
    format: typeof o.format === "string" ? o.format : "",
    version: typeof o.version === "number" ? o.version : 1,
    warnings: Array.isArray(o.warnings) ? o.warnings.filter((w): w is string => typeof w === "string") : [],
  };
}

/**
 * Files delivered in this chat, including those a specialist published. Refreshes while Clara
 * works and once more when she finishes.
 */
export function SessionArtifacts({ sessionId, busy }: { readonly sessionId: string | undefined; readonly busy: boolean }) {
  const [items, setItems] = useState<ArtifactCardData[]>([]);

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    const load = async () => {
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/artifacts`, { cache: "no-store" }).catch(() => undefined);
      if (!res?.ok || cancelled) return;
      const body = (await res.json()) as { artifacts: ArtifactCardData[] };
      if (!cancelled) setItems(body.artifacts);
    };
    // Loads on open, every few seconds while Clara works, and once more when she stops.
    void load();
    const timer = busy ? setInterval(load, 5000) : undefined;
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [sessionId, busy]);

  if (items.length === 0) return null;
  return (
    <section aria-label="Files in this chat" className="space-y-2">
      <h2 className="font-medium text-muted-foreground text-xs uppercase tracking-wide">Files</h2>
      {items.map((a) => (
        <ArtifactCard artifact={a} key={a.id} />
      ))}
    </section>
  );
}
