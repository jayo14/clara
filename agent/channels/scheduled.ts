import { defineChannel, POST } from "eve/channels";

/**
 * Where work the person scheduled runs. Each item gets its own session, owned by that person, so it
 * opens in the web client like any chat and its approvals wait for them there. Only
 * agent/schedules/due-work.ts sends here.
 *
 * The one route is always closed. A build holds two copies of this file, and eve tells that the copy
 * the schedule imports is this channel by its routes; without any, no scheduled work can start.
 */
export default defineChannel<undefined, { itemId: string }>({
  routes: [POST("/eve/v1/scheduled", async () => new Response(null, { status: 404 }))],
  receive({ message, target, ...send }, { from }) {
    return from(`item:${target.itemId}`).send(message, send);
  },
});
