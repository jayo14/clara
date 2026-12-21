import { defineState } from "eve/context";

/**
 * Per-session delegation ledger. Updated by agent/hooks/delegation-ledger.ts when a
 * `delegate` call settles, read by the root approval policy before the next one.
 */
export const delegationLedger = defineState("clara.delegation-ledger", () => ({
  spawned: 0,
  calls: 0,
}));

/** How many agents a settled `delegate` output says it actually started. */
export function spawnedFromOutput(output: unknown): number {
  if (output && typeof output === "object" && "spawned" in output) {
    const spawned = (output as { spawned: unknown }).spawned;
    if (typeof spawned === "number" && Number.isFinite(spawned) && spawned >= 0) return Math.floor(spawned);
  }
  return 0;
}

/** Number of assignments a pending `delegate` call asks for. */
export function requestedAssignments(toolInput: unknown): number {
  if (toolInput && typeof toolInput === "object" && "assignments" in toolInput) {
    const assignments = (toolInput as { assignments: unknown }).assignments;
    if (Array.isArray(assignments)) return assignments.length;
  }
  return 0;
}
