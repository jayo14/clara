import { defineWorkflowTool } from "eve/tools";
import { WIDE_LIMITS, wideCsv, wideItems, type WideRow } from "../../shared/wide";
import type { DeliveredFile } from "../lib/deliveries";
import { applyHat } from "../lib/hats";
import { webUserId } from "../lib/principal";
import { runBatch } from "../lib/run-batch";
import { loadHats, recordBatch, recordVerified } from "../lib/run-record";
import { answerToResult, toRow, WideAnswerSchema, wideAssignments, wideProblems, WideRunInputSchema } from "../lib/wide";

/** One agent per item, each with a fresh context, answers in one table (ADR 0014). */
export default defineWorkflowTool({
  description: [
    "Do the same thing for every item in a list, with one agent per item working side by side, and get one table back.",
    `Use it for about ${WIDE_LIMITS.minItems + 1} to ${WIDE_LIMITS.maxItems} similar items: compare these 20 companies, check each of these links, find a contact for every venue. Each agent sees only its own item, so the last one is done as carefully as the first.`,
    "Use delegate instead when the jobs differ or depend on each other. Find the list first if the user didn't give one.",
    "Agents read and search only. The table is saved for the user as a CSV file. Items that failed are listed with the reason; say so, and never fill them in yourself.",
  ].join("\n"),
  inputSchema: WideRunInputSchema,
  async *execute(input, ctx) {
    "use workflow";

    const items = wideItems(input.task, input.items);
    const errors = wideProblems(input, items);
    if (errors.length > 0) return { ok: false as const, spawned: 0, errors, rows: [] as WideRow[] };

    const ownerId = webUserId(ctx.session.auth.current);
    const sessionId = ctx.session.parent?.rootSessionId ?? ctx.session.id;
    const hats = await loadHats(ownerId);
    const assignments = wideAssignments(input, items, ctx.callId).map((a) => applyHat(a, hats[a.target]));
    await recordBatch(ownerId, sessionId, ctx.callId, [assignments]);

    const { results, spawned } = yield* runBatch(ctx, {
      ownerId,
      sessionId,
      assignments,
      maxParallel: await parallelism(ownerId ?? null),
      triesEach: 2,
      answer: { schema: WideAnswerSchema, toResult: answerToResult },
    });

    const columns = input.columns.map((c) => c.name.trim());
    const rows = items.map((i) => toRow(i.item, columns, results.get(i.id)));
    const file = await saveTable(ownerId ?? null, sessionId, input.title, wideCsv(columns, rows));
    await recordVerified(ownerId, ctx.callId, []);
    const missing = rows.filter((r) => !r.ok).length;
    return {
      ok: true as const,
      spawned,
      errors: [] as string[],
      rows,
      ...(file ? { deliveredFiles: [file] } : {}),
      note: `${rows.length - missing} of ${rows.length} items answered. Spot-check a few rows against their sources before you rely on them. "unknown" means the agent looked and didn't find it.`,
    };
  },
});

async function parallelism(userId: string | null): Promise<number> {
  "use step";
  const [{ modelSourceFor }, { wideParallelism }] = await Promise.all([import("../lib/models"), import("../../shared/model-routing")]);
  return wideParallelism(await modelSourceFor(userId));
}

/** Trusted code writes the table, so no model has to copy fifty rows. */
async function saveTable(ownerId: string | null, sessionId: string, title: string, csv: string): Promise<DeliveredFile | undefined> {
  "use step";
  if (!process.env.DATABASE_URL) return undefined;
  const [{ getDb }, { publishArtifact }, { artifactStoreFor }, { toDelivered }] = await Promise.all([
    import("../../shared/db/client"),
    import("../../shared/artifacts/registry"),
    import("../../shared/artifacts/store"),
    import("../lib/deliveries"),
  ]);
  const db = await getDb();
  const store = artifactStoreFor(db, { BLOB_READ_WRITE_TOKEN: process.env.BLOB_READ_WRITE_TOKEN, VERCEL: process.env.VERCEL });
  const name = `${title.replace(/[\\/:*?"<>|]+/g, " ").trim()}.csv`;
  const { artifact } = await publishArtifact(db, store, { ownerId, sessionId, name, bytes: new TextEncoder().encode(csv) });
  return toDelivered(artifact);
}
