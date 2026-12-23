import { defineState } from "eve/context";

/**
 * Per-session delegation ledger. Updated by agent/hooks/delegation-ledger.ts when a
 * `delegate` call settles, read by the root approval policy before the next one.
 */
export interface DelegationLedger {
  spawned: number;
  calls: number;
  /** Agents started per assignment id, retries included. Bounded by MAX_ATTEMPTS_PER_ASSIGNMENT. */
  attempts?: Record<string, number>;
  /** Agents started by wide runs, which have a budget of their own. */
  wide?: number;
}

export const delegationLedger = defineState<DelegationLedger>("clara.delegation-ledger", () => ({
  spawned: 0,
  calls: 0,
  attempts: {},
}));

/** Adds one attempt for each assignment id that started an agent. */
export function recordAttempts(attempts: Readonly<Record<string, number>> | undefined, ids: readonly string[]): Record<string, number> {
  const next = { ...(attempts ?? {}) };
  for (const id of ids) next[id] = (next[id] ?? 0) + 1;
  return next;
}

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
