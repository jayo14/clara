import { call } from "eve/events";
import { defineHook } from "eve/hooks";
import { startedAssignmentIds } from "../lib/failures";
import { delegationLedger, recordAttempts, spawnedFromOutput } from "../lib/ledger";

/** Counts every agent `delegate` and `wide_run` started, whatever the outcome, against the session budget. */
export default defineHook({
  events: {
    "call.settled"(event, ctx) {
      const settled = call(ctx.view, event.data.callId);
      if (settled?.name === "wide_run") {
        const wide = spawnedFromOutput(settled.output);
        delegationLedger.update((ledger) => ({ ...ledger, wide: (ledger.wide ?? 0) + wide }));
        return;
      }
      if (settled?.name !== "delegate") return;
      const spawned = spawnedFromOutput(settled.output);
      const started = startedAssignmentIds(settled.output);
      delegationLedger.update((ledger) => ({
        ...ledger,
        spawned: ledger.spawned + spawned,
        calls: ledger.calls + 1,
        attempts: recordAttempts(ledger.attempts, started),
      }));
    },
  },
});
