import { defineSchedule } from "eve/schedules";
import scheduled from "../channels/scheduled";
import { WEB_AUTHENTICATOR } from "../lib/principal";

/**
 * Starts work a person planned for this minute (Schedules in the web client). It runs as that person:
 * their key, connections, limits and approvals. The item id makes a retried start reach the same turn.
 */
export default defineSchedule({
  cron: "* * * * *",
  async run({ to }) {
    if (!process.env.DATABASE_URL) return;
    const [{ getDb }, schedule, { recordChat }, { user }, { eq }, { ROUTINES, routinePrompt }, { tell, toldSince }] = await Promise.all([
      import("../../shared/db/client"),
      import("../../shared/schedule"),
      import("../../shared/chats"),
      import("../../shared/db/schema"),
      import("drizzle-orm"),
      import("../../shared/routines"),
      import("../../shared/notifications"),
    ]);
    const db = await getDb();
    for (const item of await schedule.claimDue(db)) {
      const [owner] = await db.select().from(user).where(eq(user.id, item.ownerId));
      const prompt = item.routine
        ? routinePrompt(item.routine, item.note, await toldSince(db, item.ownerId, new Date(Date.now() - 86_400_000)))
        : item.prompt;
      if (!owner || !prompt) continue;
      try {
        const delivery = await to(scheduled, { itemId: item.id }).send(prompt, {
          title: item.title,
          idempotencyKey: `scheduled:${item.id}`,
          auth: {
            authenticator: WEB_AUTHENTICATOR,
            principalId: owner.id,
            principalType: "user",
            attributes: { email: owner.email, name: owner.name },
          },
        });
        await recordChat(db, owner.id, delivery.sessionId, item.title, null, item.routine ? ROUTINES[item.routine].quiet : false);
        await schedule.markStarted(db, item.id, delivery.sessionId);
      } catch (error) {
        await schedule.markFailed(db, item.id, error instanceof Error ? error.message : "Couldn't start.");
        await tell(db, owner.id, null, { kind: "problem", title: `${item.title} couldn't start`, body: "Clara tries again next time. If it keeps happening, check Settings → API keys." });
      }
    }
  },
});
