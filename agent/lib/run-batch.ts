import type { WorkflowToolContext } from "eve/tools";
import { createHook, sleep } from "eve/workflow";
import type { z } from "zod";
import type { AgentAssignment, AgentResult, ChildResult } from "./contracts";
import { withFailure } from "./failures";
import { blockedByDependency, type ChildOutcome, normalizeResult, readyToStart, renderBrief, stoppedByUser } from "./policy";
import { applySignal, renderNote, runHookToken, type RunSignal, type RunState } from "./run-control";
import { recordFinish, recordStart } from "./run-record";

/**
 * Runs a set of agents to the end, for `delegate` and `wide_run`: dependency order, a cap on how many
 * run at once, time budgets, second tries, and the person's pause, stop and notes. Part of a workflow
 * body, so everything here must replay the same way; clocks and writes are steps.
 */

/** What each agent must answer with, and how that reads as a normal result. */
export interface AnswerShape<T> {
  schema: z.ZodType<T>;
  toResult: (answer: T) => ChildResult;
}

export interface BatchOptions<T> {
  ownerId: string | undefined;
  sessionId: string;
  assignments: AgentAssignment[];
  maxParallel: number;
  /** How often one job may run when it fails for a reason that may pass, first try included. */
  triesEach: number;
  answer: AnswerShape<T>;
}

export interface BatchProgress {
  status: string;
  paused: boolean;
  held: string[];
}

export interface BatchOutcome {
  results: Map<string, AgentResult>;
  spawned: number;
  startedAt: number;
}

export async function* runBatch<T>(ctx: WorkflowToolContext, options: BatchOptions<T>): AsyncGenerator<BatchProgress, BatchOutcome, void> {
  const { ownerId, sessionId, assignments } = options;

  // The person can pause, stop or write to a running batch from the web client.
  const hook = createHook<RunSignal>({ token: runHookToken(sessionId, ctx.callId) });
  await hook.getConflict();
  const signals = hook[Symbol.asyncIterator]();
  let nextSignal = signals.next();

  const results = new Map<string, AgentResult>();
  const tries = new Map<string, number>();
  const children = new Map<string, { agent: Child; settled: Promise<AgentResult>; startedAt: number }>();
  let waiting = assignments;
  let state: RunState = { paused: false, stopped: false, held: [] };
  let spawned = 0;
  const startedAt = await now();

  const settle = async (raw: AgentResult) => {
    const result = withFailure(raw);
    children.delete(result.id);
    const again = result.failure?.retryable && (tries.get(result.id) ?? 0) < options.triesEach && assignments.find((a) => a.id === result.id);
    if (again) {
      waiting = [...waiting, again];
      return;
    }
    results.set(result.id, result);
    await recordFinish(ownerId, sessionId, ctx.callId, result);
  };

  // An assignment starts as soon as everything it depends on has settled and a slot is free.
  while ((waiting.length > 0 || children.size > 0) && !state.stopped && !ctx.abortSignal.aborted) {
    const ready = state.paused ? [] : readyToStart(waiting.filter((a) => !state.held.includes(a.id)), new Set(results.keys()), children.size, options.maxParallel);
    waiting = waiting.filter((a) => !ready.includes(a));
    for (const assignment of ready) {
      const failedDeps = assignment.dependencies.filter((dep) => results.get(dep)?.status !== "completed");
      if (failedDeps.length > 0) {
        await settle(blockedByDependency(assignment, failedDeps));
        continue;
      }
      spawned += 1;
      tries.set(assignment.id, (tries.get(assignment.id) ?? 0) + 1);
      await recordStart(ownerId, ctx.callId, assignment.id);
      const deps = assignment.dependencies.flatMap((dep) => results.get(dep) ?? []);
      const agent = ctx.agent(assignment.target);
      const began = await now();
      children.set(assignment.id, { agent, startedAt: began, settled: runAssignment(agent, assignment, renderBrief(assignment, deps), began, ctx.abortSignal, options.answer) });
    }
    // Something may have been blocked rather than started; look again before waiting.
    if (ready.length > 0 && children.size === 0) continue;

    yield {
      status: state.paused
        ? `Paused by the user. ${children.size} still finishing, ${waiting.length} waiting.`
        : `${results.size} of ${assignments.length} done. Running ${runningLabel([...children.keys()])}.`,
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

  if (results.size < assignments.length) {
    const at = await now();
    for (const a of assignments) {
      if (results.has(a.id)) continue;
      const child = children.get(a.id);
      await settle(stoppedByUser(a, child !== undefined, child ? at - child.startedAt : 0));
    }
  }

  return { results, spawned, startedAt };
}

function runningLabel(ids: readonly string[]): string {
  if (ids.length === 0) return "nothing";
  return ids.length > 6 ? `${ids.length} agents` : ids.join(", ");
}

/** Never trust the shape blindly: an invalid payload counts as no structured result. */
function readAnswer<T>(answer: AnswerShape<T>, data: unknown): ChildResult | undefined {
  if (data === undefined) return undefined;
  const parsed = answer.schema.safeParse(data);
  return parsed.success ? answer.toResult(parsed.data) : undefined;
}

type Child = ReturnType<WorkflowToolContext["agent"]>;

async function runAssignment<T>(
  child: Child,
  assignment: AgentAssignment,
  brief: string,
  startedAt: number,
  signal: AbortSignal,
  answer: AnswerShape<T>,
): Promise<AgentResult> {
  const outcome: ChildOutcome = await Promise.race([
    child.send(brief, { outputSchema: answer.schema, signal }).then((response) => response.result()).then(
      (r): ChildOutcome => ({
        kind: "result",
        status: r.status,
        data: readAnswer(answer, r.data),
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

/** Clocks are side effects: read them in a step so replay sees the recorded value. */
export async function now(): Promise<number> {
  "use step";
  return Date.now();
}
