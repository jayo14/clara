import { call } from "eve/events";
import { defineHook } from "eve/hooks";
import { delegationLedger, spawnedFromOutput } from "../lib/ledger";

/** Counts every agent `delegate` started, whatever the outcome, against the session budget. */
export default defineHook({
  events: {
    "call.settled"(event, ctx) {
      const settled = call(ctx.view, event.data.callId);
      if (settled?.name !== "delegate") return;
      const spawned = spawnedFromOutput(settled.output);
      delegationLedger.update((ledger) => ({ spawned: ledger.spawned + spawned, calls: ledger.calls + 1 }));
    },
  },
});
