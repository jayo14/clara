import type { ToolContext } from "eve/tools";
import { MAX_ARTIFACT_BYTES } from "../../shared/artifacts/formats";
import type { Inspection } from "../../shared/artifacts/inspect";
import type { PublishResult } from "../../shared/artifacts/registry";
import { shq } from "./repo-workspace";
import { WEB_AUTHENTICATOR } from "./web-auth";

/*
 * Publishing a sandbox file as an artifact. The file is read by trusted code, inspected, stored
 * privately and versioned under the conversation's root session, so the person sees one list of
 * deliverables whichever specialist produced them.
 */

export interface PublishDeps {
  /** Size of a sandbox file in bytes, or null when it doesn't exist or isn't a regular file. */
  fileSize(path: string): Promise<number | null>;
  readFile(path: string): Promise<Uint8Array | null>;
  publish(input: { name: string; bytes: Uint8Array; sourcePath: string }): Promise<PublishResult>;
}

export type PublishToolResult =
  | {
      ok: true;
      artifactId: string;
      name: string;
      version: number;
      created: boolean;
      format: string;
      size: number;
      url: string;
      summary: Record<string, unknown>;
      warnings: string[];
    }
  | { ok: false; code: string; error: string };

/** A workspace-relative path with no parent segments. */
export function checkSandboxPath(path: string): string | undefined {
  const p = path.trim();
  if (!p) return "Give the path of the file to publish.";
  if (p.startsWith("/") || p.startsWith("~")) return "Use a path relative to the workspace, such as outputs/report.docx.";
  if (p.split(/[\\/]/).includes("..")) return "The path can't contain '..'.";
  return undefined;
}

export async function publishFromSandbox(deps: PublishDeps, input: { path: string; name?: string | undefined }): Promise<PublishToolResult> {
  const bad = checkSandboxPath(input.path);
  if (bad) return { ok: false, code: "BAD_PATH", error: bad };
  const size = await deps.fileSize(input.path);
  if (size === null) return { ok: false, code: "NOT_FOUND", error: `${input.path} doesn't exist in the workspace. Generate the file first.` };
  if (size > MAX_ARTIFACT_BYTES) return { ok: false, code: "TOO_LARGE", error: `${input.path} is ${size} bytes; the limit is ${MAX_ARTIFACT_BYTES}.` };
  const bytes = await deps.readFile(input.path);
  if (!bytes) return { ok: false, code: "NOT_FOUND", error: `${input.path} couldn't be read.` };
  const name = input.name?.trim() || input.path.split("/").pop() || input.path;
  try {
    const { artifact, created } = await deps.publish({ name, bytes, sourcePath: input.path });
    return {
      ok: true,
      artifactId: artifact.id,
      name: artifact.name,
      version: artifact.version,
      created,
      format: artifact.format,
      size: artifact.size,
      url: `/artifacts/${artifact.id}`,
      summary: summarize(artifact.inspection),
      warnings: artifact.warnings,
    };
  } catch (e) {
    const err = e as Error & { code?: string };
    if (err.name === "ArtifactRejected") return { ok: false, code: err.code ?? "REJECTED", error: err.message };
    throw e;
  }
}

/** A compact view of the inspection for the model: enough to verify, small enough for context. */
export function summarize(i: Inspection): Record<string, unknown> {
  switch (i.kind) {
    case "docx":
      return {
        title: i.title,
        wordCount: i.wordCount,
        headings: i.headings.slice(0, 40).map((h) => `${"#".repeat(Math.max(1, h.level))} ${h.text}`),
        tables: i.tables,
        images: i.images,
      };
    case "xlsx":
      return {
        title: i.title,
        sheets: i.sheets.map((s) => ({ name: s.name, rows: s.rows, formulas: s.formulas, dimension: s.dimension, firstRows: s.preview.slice(0, 3) })),
      };
    case "pptx":
      return {
        title: i.title,
        slideCount: i.slides.length,
        slides: i.slides.slice(0, 40).map((s) => ({ n: s.index, title: s.title ?? null, bullets: s.text.length, images: s.images, notes: s.hasNotes })),
      };
    case "pdf":
      return { title: i.title, author: i.author, pageCount: i.pageCount, firstPage: i.pageSizes[0] };
    case "text":
      return { format: i.format, lines: i.lines, ...(i.table ? { firstRows: i.table.slice(0, 3) } : { start: i.excerpt.slice(0, 300) }) };
  }
}

/** The signed-in web user behind this turn, or null for local runs without one. */
export function artifactOwner(ctx: Pick<ToolContext, "session">): string | null {
  const auth = ctx.session.auth.current;
  return auth?.principalType === "user" && auth.authenticator === WEB_AUTHENTICATOR ? auth.principalId : null;
}

/** The conversation's top-level session: subagents publish into their root's artifact list. */
export function rootSessionId(ctx: Pick<ToolContext, "session">): string {
  return ctx.session.parent?.rootSessionId ?? ctx.session.id;
}

export async function sandboxPublishDeps(ctx: ToolContext): Promise<PublishDeps> {
  const sandbox = await ctx.getSandbox();
  const [{ getDb }, { publishArtifact }, { artifactStoreFor }] = await Promise.all([
    import("../../shared/db/client"),
    import("../../shared/artifacts/registry"),
    import("../../shared/artifacts/store"),
  ]);
  const db = await getDb();
  const store = artifactStoreFor(db, { BLOB_READ_WRITE_TOKEN: process.env.BLOB_READ_WRITE_TOKEN, VERCEL: process.env.VERCEL });
  const ownerId = artifactOwner(ctx);
  const sessionId = rootSessionId(ctx);
  return {
    async fileSize(path) {
      const r = await sandbox.run({ command: `test -f ${shq(path)} && wc -c < ${shq(path)}` });
      if (r.exitCode !== 0) return null;
      const n = Number.parseInt(r.stdout.trim(), 10);
      return Number.isFinite(n) ? n : null;
    },
    async readFile(path) {
      return (await sandbox.readBinaryFile({ path })) ?? null;
    },
    publish: ({ name, bytes, sourcePath }) => publishArtifact(db, store, { ownerId, sessionId, name, bytes, sourcePath }),
  };
}

export interface DeliveredFile {
  artifactId: string;
  name: string;
  version: number;
  format: string;
  url: string;
  sourcePath: string | null;
  warnings: string[];
}

const DELIVERABLE = /\.(docx|xlsx|pptx|pdf|csv|md|markdown|txt)$/i;

/**
 * Checks specialists' artifact claims against what was actually published. A claimed office file,
 * PDF or text deliverable that no publish_artifact call stored is reported, so Clara doesn't tell
 * the person a file exists when it doesn't.
 */
export function reconcileDeliveries(
  results: readonly { id: string; artifacts: readonly string[] }[],
  files: readonly DeliveredFile[],
): { files: DeliveredFile[]; unpublished: { assignment: string; claim: string }[] } {
  const matches = (claim: string, f: DeliveredFile) => {
    const c = claim.trim().replace(/^\.\//, "");
    return (
      c === f.url ||
      c.endsWith(f.url) ||
      c === f.artifactId ||
      c === f.name ||
      (f.sourcePath !== null && (c === f.sourcePath || c.endsWith(`/${f.sourcePath}`)))
    );
  };
  const unpublished: { assignment: string; claim: string }[] = [];
  for (const r of results) {
    for (const claim of r.artifacts) {
      if (!DELIVERABLE.test(claim.split("?")[0] ?? claim)) continue;
      if (!files.some((f) => matches(claim, f))) unpublished.push({ assignment: r.id, claim });
    }
  }
  return { files: [...files], unpublished };
}

export function toDelivered(a: {
  id: string;
  name: string;
  version: number;
  format: string;
  sourcePath: string | null;
  warnings: string[];
}): DeliveredFile {
  return { artifactId: a.id, name: a.name, version: a.version, format: a.format, url: `/artifacts/${a.id}`, sourcePath: a.sourcePath, warnings: a.warnings };
}
