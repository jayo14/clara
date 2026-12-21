import { defineWorkflowTool, type WorkflowToolContext } from "eve/tools";
import { sleep } from "eve/workflow";
import { withFailure } from "../lib/failures";
import {
  ChildResultSchema,
  DELEGATION_LIMITS,
  DelegateInputSchema,
  SPECIALISTS,
  type AgentAssignment,
  type AgentResult,
} from "../lib/contracts";
import {
  blockedByDependency,
  chunk,
  normalizeResult,
  renderBrief,
  validateBatch,
  type ChildOutcome,
} from "../lib/policy";

const roster = Object.entries(SPECIALISTS)
  .map(([name, spec]) => `- ${name}: ${spec.description}`)
  .join("\n");

/**
 * The only way Clara spawns agents (ADR 0002). Validates the batch, runs it in
 * dependency waves with bounded parallelism and time budgets, and returns one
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

    const results = new Map<string, AgentResult>();
    let spawned = 0;

    for (const [waveIndex, wave] of validation.waves.entries()) {
      for (const group of chunk(wave, DELEGATION_LIMITS.maxParallel)) {
        yield {
          status: `Wave ${waveIndex + 1}/${validation.waves.length}: running ${group.map((a) => `${a.id} (${a.target})`).join(", ")}`,
        };

        const settled = await Promise.all(
          group.map(async (assignment): Promise<AgentResult> => {
            const failedDeps = assignment.dependencies.filter((dep) => results.get(dep)?.status !== "completed");
            if (failedDeps.length > 0) return blockedByDependency(assignment, failedDeps);

            spawned += 1;
            const deps = assignment.dependencies.flatMap((dep) => results.get(dep) ?? []);
            return runAssignment(assignment, renderBrief(assignment, deps), ctx);
          }),
        );
        for (const result of settled) results.set(result.id, withFailure(result));
      }
    }

    const ordered = input.assignments.flatMap((a) => results.get(a.id) ?? []);
    return {
      ok: true as const,
      spawned,
      errors: [] as string[],
      results: ordered,
      note: "Verify these results before relying on them. 'completed' is the agent's own claim; check artifacts and evidence.",
    };
  },
});

async function runAssignment(assignment: AgentAssignment, brief: string, ctx: WorkflowToolContext): Promise<AgentResult> {
  const startedAt = await now();
  const child = ctx.agent(assignment.target);
  const response = await child.send(brief, { outputSchema: ChildResultSchema, signal: ctx.abortSignal });

  const outcome: ChildOutcome = await Promise.race([
    response.result().then(
      (r): ChildOutcome => ({
        kind: "result",
        status: r.status,
        // Never trust the shape blindly: an invalid payload counts as no structured result.
        data: r.data === undefined ? undefined : ChildResultSchema.safeParse(r.data).data,
        reply: r.reply,
        error: r.status === "failed" ? r.error?.message : undefined,
      }),
    ),
    sleep(assignment.budget.maxDurationMs).then((): ChildOutcome => ({ kind: "timeout" })),
  ]);

  const finishedAt = await now();
  return normalizeResult(assignment, outcome, finishedAt - startedAt);
}

/** Clocks are side effects: read them in a step so replay sees the recorded value. */
async function now(): Promise<number> {
  "use step";
  return Date.now();
}
