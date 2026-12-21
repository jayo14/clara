import { defineWorkflowTool, type WorkflowToolContext } from "eve/tools";
import { createHook, sleep } from "eve/workflow";
import { type DeliveredFile, reconcileDeliveries } from "../lib/deliveries";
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
  normalizeResult,
  readyToStart,
  renderBrief,
  stoppedByUser,
  validateBatch,
  type ChildOutcome,
} from "../lib/policy";
import { applyHat } from "../lib/hats";
import { webUserId } from "../lib/principal";
import { applySignal, renderNote, runHookToken, type RunSignal, type RunState } from "../lib/run-control";
import { loadHats, recordBatch, recordFinish, recordStart, recordVerified } from "../lib/run-record";

const roster = Object.entries(SPECIALISTS)
  .map(([name, spec]) => `- ${name}: ${spec.description}`)
  .join("\n");

/**
 * The only way Clara spawns agents (ADR 0002). Validates the batch, runs it in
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

    // The person can pause, stop or write to a running batch from the web client.
    const hook = createHook<RunSignal>({ token: runHookToken(sessionId, ctx.callId) });
    await hook.getConflict();
    const signals = hook[Symbol.asyncIterator]();
    let nextSignal = signals.next();

    const results = new Map<string, AgentResult>();
    const children = new Map<string, { agent: Child; settled: Promise<AgentResult>; startedAt: number }>();
    let waiting = waves.flat();
    let state: RunState = { paused: false, stopped: false, held: [] };
    let spawned = 0;
    const startedAt = await now();

    const settle = async (result: AgentResult) => {
      results.set(result.id, withFailure(result));
      children.delete(result.id);
      await recordFinish(ownerId, sessionId, ctx.callId, result);
    };

    // An assignment starts as soon as everything it depends on has settled and a slot is free.
    while ((waiting.length > 0 || children.size > 0) && !state.stopped && !ctx.abortSignal.aborted) {
      const ready = state.paused ? [] : readyToStart(waiting.filter((a) => !state.held.includes(a.id)), new Set(results.keys()), children.size);
      waiting = waiting.filter((a) => !ready.includes(a));
      for (const assignment of ready) {
        const failedDeps = assignment.dependencies.filter((dep) => results.get(dep)?.status !== "completed");
        if (failedDeps.length > 0) {
          await settle(blockedByDependency(assignment, failedDeps));
          continue;
        }
        spawned += 1;
        await recordStart(ownerId, ctx.callId, assignment.id);
        const deps = assignment.dependencies.flatMap((dep) => results.get(dep) ?? []);
        const agent = ctx.agent(assignment.target);
        const began = await now();
        children.set(assignment.id, { agent, startedAt: began, settled: runAssignment(agent, assignment, renderBrief(assignment, deps), began, ctx.abortSignal) });
      }
      // Something may have been blocked rather than started; look again before waiting.
      if (ready.length > 0 && children.size === 0) continue;

      yield {
        status: state.paused
          ? `Paused by the user. ${children.size} still finishing, ${waiting.length} waiting.`
          : `${results.size} of ${input.assignments.length} done. Running ${[...children.keys()].join(", ") || "nothing"}.`,
        paused: state.paused,
        held: [...state.held],
      };

      const event = await Promise.race([...[...children.values()].map((c) => c.settled), nextSignal]);
      if ("status" in event) {
        await settle(event);
        continue;
      }
      if (event.done) break;
      nextSignal = signals.next();
      state = applySignal(state, event.value);
      if (event.value.type === "note") {
        // Joins the agent's running turn, which still ends with its one structured result.
        const child = children.get(event.value.assignmentId);
        if (child) await child.agent.send(renderNote(event.value.text), { signal: ctx.abortSignal });
      }
    }
    hook.dispose();

    if (results.size < input.assignments.length) {
      const at = await now();
      for (const a of waves.flat()) {
        if (results.has(a.id)) continue;
        const child = children.get(a.id);
        await settle(stoppedByUser(a, child !== undefined, child ? at - child.startedAt : 0));
      }
    }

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

type Child = ReturnType<WorkflowToolContext["agent"]>;

async function runAssignment(child: Child, assignment: AgentAssignment, brief: string, startedAt: number, signal: AbortSignal): Promise<AgentResult> {
  const outcome: ChildOutcome = await Promise.race([
    child.send(brief, { outputSchema: ChildResultSchema, signal }).then((response) => response.result()).then(
      (r): ChildOutcome => ({
        kind: "result",
        status: r.status,
        // Never trust the shape blindly: an invalid payload counts as no structured result.
        data: r.data === undefined ? undefined : ChildResultSchema.safeParse(r.data).data,
        reply: r.reply,
        error: r.status === "failed" ? r.error?.message : undefined,
      }),
      // One agent that can't start must not take the rest of the batch down with it.
      (error: unknown): ChildOutcome => ({ kind: "result", status: "failed", error: error instanceof Error ? error.message : String(error) }),
    ),
    sleep(assignment.budget.maxDurationMs).then((): ChildOutcome => ({ kind: "timeout" })),
  ]);

  const finishedAt = await now();
  return normalizeResult(assignment, outcome, finishedAt - startedAt);
}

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

/** Clocks are side effects: read them in a step so replay sees the recorded value. */
async function now(): Promise<number> {
  "use step";
  return Date.now();
}
