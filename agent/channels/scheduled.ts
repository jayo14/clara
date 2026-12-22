import { defineChannel } from "eve/channels";

/**
 * Where work the person scheduled runs. Each item gets its own session, owned by that person, so it
 * opens in the web client like any chat and its approvals wait for them there. No routes: only
 * agent/schedules/due-work.ts sends here.
 */
export default defineChannel<undefined, { itemId: string }>({
  routes: [],
  receive({ message, target, ...send }, { from }) {
    return from(`item:${target.itemId}`).send(message, send);
  },
});
