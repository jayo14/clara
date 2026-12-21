import { call, failure, openInteractions } from "eve/events";
import { defineHook, type HookContext } from "eve/hooks";
import type { TaskPatch } from "../../shared/tasks";
import { planState } from "../lib/plan-state";
import { webUserId } from "../lib/principal";
import { settledStatus, startsWork, waitingLabel } from "../lib/task-status";

/**
 * Keeps the person's task list true to the session: planning, working, waiting for them, done or
 * failed. A failed write is logged and dropped, because a hook that throws fails the turn.
 */
async function save(ctx: HookContext, patch: TaskPatch): Promise<void> {
  const ownerId = webUserId(ctx.session.auth.current);
  if (!ownerId || !process.env.DATABASE_URL) return;
  try {
    const [{ getDb }, { updateTask }] = await Promise.all([import("../../shared/db/client"), import("../../shared/tasks")]);
    await updateTask(await getDb(), ownerId, ctx.session.id, patch);
  } catch (error) {
    console.warn("clara: couldn't record task status", error instanceof Error ? error.message : error);
  }
}

const currentPlan = () => {
  const plan = planState.get();
  return plan ? { steps: plan.steps.map(({ id, title, status }) => ({ id, title, status })) } : undefined;
};

export default defineHook({
  events: {
    async "turn.started"(_event, ctx) {
      await save(ctx, { status: planState.get() ? "executing" : "planning", waitingFor: null, failure: null });
    },
    async "call.started"(event, ctx) {
      if (startsWork(call(ctx.view, event.data.callId)?.name ?? "")) await save(ctx, { status: "executing" });
    },
    async "call.settled"(_event, ctx) {
      const plan = currentPlan();
      if (plan) await save(ctx, { plan });
    },
    async "interaction.opened"(event, ctx) {
      await save(ctx, { status: "waiting", waitingFor: waitingLabel(event.data) });
    },
    async "interaction.settled"(_event, ctx) {
      const open = openInteractions(ctx.view).at(-1);
      await save(ctx, open ? { status: "waiting", waitingFor: waitingLabel(open) } : { status: "executing", waitingFor: null });
    },
    async "turn.settled"(event, ctx) {
      const plan = currentPlan();
      await save(ctx, {
        status: settledStatus(event.data.outcome),
        waitingFor: null,
        failure: event.data.outcome === "failed" ? (failure(ctx.view, event.data.turnId)?.message ?? "The last step failed.") : null,
        ...(plan ? { plan } : {}),
      });
    },
  },
});
