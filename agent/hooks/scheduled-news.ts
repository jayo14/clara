import { failure } from "eve/events";
import { defineHook, type HookContext } from "eve/hooks";
import { webUserId } from "../lib/principal";
import { waitingLabel } from "../lib/task-status";

/**
 * Work that started on its own has nobody watching it. This tells the person when it waits for their
 * OK, when it finished without saying so itself, and when it failed. Never fails the turn.
 */
async function news(ctx: HookContext, event: { waiting: string } | { settled: "completed" | "failed"; reason?: string | undefined }): Promise<void> {
  const ownerId = webUserId(ctx.session.auth.current);
  if (!ownerId || ctx.session.parent || !process.env.DATABASE_URL) return;
  try {
    const [{ getDb }, { itemForSession }, { hasNotified, tell }, { ROUTINES }] = await Promise.all([
      import("../../shared/db/client"),
      import("../../shared/schedule"),
      import("../../shared/notifications"),
      import("../../shared/routines"),
    ]);
    const db = await getDb();
    const item = await itemForSession(db, ownerId, ctx.session.id);
    if (!item) return;
    if ("waiting" in event) {
      await tell(db, ownerId, ctx.session.id, { kind: "needs_you", title: `${item.title}: Clara needs your OK`.slice(0, 120), body: event.waiting });
    } else if (event.settled === "failed") {
      await tell(db, ownerId, ctx.session.id, { kind: "problem", title: `${item.title} didn't finish`.slice(0, 120), body: (event.reason ?? "").slice(0, 600) });
    } else if (!(item.routine && ROUTINES[item.routine].quiet) && !(await hasNotified(db, ownerId, ctx.session.id))) {
      await tell(db, ownerId, ctx.session.id, { kind: "update", title: `${item.title} is ready`.slice(0, 120) });
    }
  } catch (error) {
    console.warn("clara: couldn't tell the person about scheduled work", error instanceof Error ? error.message : error);
  }
}

export default defineHook({
  events: {
    async "interaction.opened"(event, ctx) {
      await news(ctx, { waiting: waitingLabel(event.data) });
    },
    async "turn.settled"(event, ctx) {
      if (event.data.outcome === "completed") await news(ctx, { settled: "completed" });
      if (event.data.outcome === "failed") await news(ctx, { settled: "failed", reason: failure(ctx.view, event.data.turnId)?.message });
    },
  },
});
