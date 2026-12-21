import "server-only";
import type { ArtifactRecord } from "../../../shared/artifacts/registry";
import type { ArtifactBytesStore } from "../../../shared/artifacts/store";
import { getDb } from "../../../shared/db/client";

let store: Promise<ArtifactBytesStore> | undefined;

/** The artifact byte store for this deployment (private Vercel Blob, or Postgres locally). */
export function getArtifactStore(): Promise<ArtifactBytesStore> {
  store ??= (async () => {
    const { artifactStoreFor } = await import("../../../shared/artifacts/store");
    return artifactStoreFor(await getDb(), { BLOB_READ_WRITE_TOKEN: process.env.BLOB_READ_WRITE_TOKEN, VERCEL: process.env.VERCEL });
  })();
  store.catch(() => {
    store = undefined;
  });
  return store;
}

/** What the browser gets about an artifact: no storage keys. */
export interface ArtifactView {
  id: string;
  sessionId: string;
  name: string;
  format: string;
  version: number;
  size: number;
  summary: string;
  warnings: string[];
  createdAt: string;
}

export async function toView(a: ArtifactRecord): Promise<ArtifactView> {
  const { describeInspection } = await import("../../../shared/artifacts/present");
  return {
    id: a.id,
    sessionId: a.sessionId,
    name: a.name,
    format: a.format,
    version: a.version,
    size: a.size,
    summary: describeInspection(a.inspection),
    warnings: a.warnings,
    createdAt: a.createdAt.toISOString(),
  };
}
