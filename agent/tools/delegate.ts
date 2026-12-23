import { defineWorkflowTool } from "eve/tools";
import { type DeliveredFile, reconcileDeliveries } from "../lib/deliveries";
import { type AgentResult, ChildResultSchema, DELEGATION_LIMITS, DelegateInputSchema, SPECIALISTS } from "../lib/contracts";
import { applyHat } from "../lib/hats";
import { validateBatch } from "../lib/policy";
import { webUserId } from "../lib/principal";
import { runBatch } from "../lib/run-batch";
import { loadHats, recordBatch, recordVerified } from "../lib/run-record";

const roster = Object.entries(SPECIALISTS)
  .map(([name, spec]) => `- ${name}: ${spec.description}`)
  .join("\n");

/**
 * How Clara gives different jobs to different agents (ADR 0002). Validates the batch, runs it in
 * dependency order with bounded parallelism and time budgets, and returns one
 * structured AgentResult per assignment. Durable: a restart replays finished
 * children from recorded results instead of spawning them again.
 */
export default defineWorkflowTool({
  description: [
    "Delegate work to specialist agents and get structured results back.",
    "Use only when delegation clearly helps (distinct expertise, parallel work, or heavy execution). Simple tasks stay with you.",
    `Limits: ${DELEGATION_LIMITS.maxAssignmentsPerCall} assignments per call, ${DELEGATION_LIMITS.maxParallel} at a time, ${DELEGATION_LIMITS.maxDelegationsPerSession} per session. Specialists cannot delegate further.`,
    "Agents never see the conversation: put everything they need in objective, expectedOutput and context.",
    "Use dependsOn when one assignment needs another's result; independent ones run in parallel.",
    "",
    "Available agents:",
    roster,
  ].join("\n"),
  inputSchema: DelegateInputSchema,
  async *execute(input, ctx) {
    "use workflow";

    const validation = validateBatch(input.assignments, {
      parentTaskId: ctx.callId,
      // The session budget is enforced by the root approval policy before this runs.
      sessionDelegationsUsed: 0,
    });
    if (!validation.ok) {
      return { ok: false as const, spawned: 0, errors: validation.errors, results: [] as AgentResult[] };
    }

    const ownerId = webUserId(ctx.session.auth.current);
    const sessionId = ctx.session.parent?.rootSessionId ?? ctx.session.id;
    const hats = await loadHats(ownerId);
    const waves = validation.waves.map((wave) => wave.map((a) => applyHat(a, hats[a.target])));
    await recordBatch(ownerId, sessionId, ctx.callId, waves);

    const { results, spawned, startedAt } = yield* runBatch(ctx, {
      ownerId,
      sessionId,
      assignments: waves.flat(),
      maxParallel: DELEGATION_LIMITS.maxParallel,
      // Clara decides on second tries herself here; each brief is different.
      triesEach: 1,
      answer: { schema: ChildResultSchema, toResult: (r) => r },
    });

    const ordered = input.assignments.flatMap((a) => results.get(a.id) ?? []);
    const published = await publishedSince(sessionId, startedAt);
    const deliveries = published === undefined ? undefined : reconcileDeliveries(ordered, published);
    await recordVerified(ownerId, ctx.callId, deliveries?.unpublished.map((u) => u.assignment) ?? []);
    return {
      ok: true as const,
      spawned,
      errors: [] as string[],
      results: ordered,
      ...(deliveries ? { deliveredFiles: deliveries.files, unpublishedClaims: deliveries.unpublished } : {}),
      note: "Verify these results before relying on them. 'completed' is the agent's own claim; check artifacts and evidence. deliveredFiles is what was actually stored for the user; a file in unpublishedClaims was never delivered.",
    };
  },
});

/** Files published in this conversation since the call began, or undefined without a database. */
async function publishedSince(sessionId: string, sinceMs: number): Promise<DeliveredFile[] | undefined> {
  "use step";
  if (!process.env.DATABASE_URL) return undefined;
  const [{ getDb }, { artifactsForSession }, { toDelivered }] = await Promise.all([
    import("../../shared/db/client"),
    import("../../shared/artifacts/registry"),
    import("../lib/deliveries"),
  ]);
  // A second of slack for clock skew between the workflow step and the database.
  const rows = await artifactsForSession(await getDb(), sessionId, new Date(sinceMs - 1000));
  return rows.map(toDelivered);
}
