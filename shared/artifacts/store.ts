import { eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { artifactContent } from "../db/schema";

/*
 * Where artifact bytes live. Production uses Vercel Blob with private access: the bytes are only
 * reachable through Clara's own download route, which checks ownership first. Local development
 * without a Blob token keeps them in Postgres so the full loop works on a laptop.
 */

export interface ArtifactBytesStore {
  readonly kind: "blob" | "db";
  put(key: string, bytes: Uint8Array, mediaType: string): Promise<void>;
  /** A stream of the stored bytes, or null when the key is missing. */
  get(key: string): Promise<ReadableStream<Uint8Array> | null>;
  delete(key: string): Promise<void>;
}

export class VercelBlobStore implements ArtifactBytesStore {
  readonly kind = "blob";
  constructor(private readonly token: string) {}

  async put(key: string, bytes: Uint8Array, mediaType: string): Promise<void> {
    const { put } = await import("@vercel/blob");
    await put(key, Buffer.from(bytes), {
      access: "private",
      contentType: mediaType,
      addRandomSuffix: false,
      allowOverwrite: false,
      token: this.token,
    });
  }

  async get(key: string): Promise<ReadableStream<Uint8Array> | null> {
    const { get } = await import("@vercel/blob");
    const res = await get(key, { access: "private", token: this.token });
    return res && res.statusCode === 200 ? res.stream : null;
  }

  async delete(key: string): Promise<void> {
    const { del } = await import("@vercel/blob");
    await del(key, { token: this.token });
  }
}

export class PostgresBytesStore implements ArtifactBytesStore {
  readonly kind = "db";
  constructor(private readonly db: Db) {}

  async put(key: string, bytes: Uint8Array): Promise<void> {
    await this.db.insert(artifactContent).values({ storageKey: key, data: bytes });
  }

  async get(key: string): Promise<ReadableStream<Uint8Array> | null> {
    const [row] = await this.db.select().from(artifactContent).where(eq(artifactContent.storageKey, key)).limit(1);
    if (!row) return null;
    const data = row.data;
    return new ReadableStream({
      start(c) {
        c.enqueue(data);
        c.close();
      },
    });
  }

  async delete(key: string): Promise<void> {
    await this.db.delete(artifactContent).where(eq(artifactContent.storageKey, key));
  }
}

export interface StoreEnv {
  BLOB_READ_WRITE_TOKEN?: string | undefined;
  VERCEL?: string | undefined;
}

/**
 * Vercel Blob when a token is configured. On Vercel without one, fail loudly instead of filling the
 * database with files; elsewhere fall back to Postgres.
 */
export function artifactStoreFor(db: Db, env: StoreEnv): ArtifactBytesStore {
  if (env.BLOB_READ_WRITE_TOKEN) return new VercelBlobStore(env.BLOB_READ_WRITE_TOKEN);
  if (env.VERCEL) {
    throw new Error("BLOB_READ_WRITE_TOKEN is not set. Connect a private Vercel Blob store to the project to keep artifacts.");
  }
  return new PostgresBytesStore(db);
}

export async function readAll(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}
