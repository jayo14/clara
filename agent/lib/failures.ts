import type { AgentResult } from "./contracts";

/**
 * Failure classification for delegated work (milestone 2c). Pure: the delegate tool
 * attaches it to each result, and the approval policy enforces the retry bound.
 */

export type FailureKind =
  | "dependency" // never started: an upstream assignment failed
  | "timeout" // ran out of its time budget
  | "no_structured_result" // finished without the required result object
  | "model_access" // the provider rejected the user's key, or none is saved
  | "transient" // rate limits, overload, network errors
  | "needs_input" // the agent reported it is blocked on something only the user can provide
  | "stopped" // the user stopped the run
  | "task"; // the work itself failed

export interface FailureInfo {
  kind: FailureKind;
  /** Whether re-running the same assignment unchanged can reasonably succeed. */
  retryable: boolean;
  advice: string;
}

/** Each assignment id may run this many times per session, retries included. */
export const MAX_ATTEMPTS_PER_ASSIGNMENT = 2;

const TRANSIENT = /\b(429|5\d\d|rate.?limit|overload|temporar|timed? ?out|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|network|unavailable)\b/i;
const MODEL_ACCESS = /MODEL_(AUTHORIZATION|CREDENTIAL)_FAILED|rejected the (provided API key|credential)|no_api_key|\b401\b|unauthori[sz]ed/i;

export function classifyFailure(result: AgentResult): FailureInfo | null {
  if (result.status === "completed") return null;
  const text = [result.summary, ...result.errors].join(" ");

  if (result.stoppedByUser) {
    return { kind: "stopped", retryable: false, advice: "The user stopped this run. Ask what they want before doing the work again." };
  }
  if (!result.started) {
    return { kind: "dependency", retryable: false, advice: "Fix or replace the failed dependency first, then run this assignment." };
  }
  if (result.timedOut) {
    return {
      kind: "timeout",
      retryable: false,
      advice: "Split the objective into smaller assignments or raise its time budget. Don't rerun it unchanged.",
    };
  }
  if (MODEL_ACCESS.test(text)) {
    return {
      kind: "model_access",
      retryable: false,
      advice: "The model provider refused the user's API key. Stop delegating and tell the user to check Settings → API keys.",
    };
  }
  if (result.status === "blocked") {
    return {
      kind: "needs_input",
      retryable: false,
      advice: "The agent needs something only the user can provide. Ask the user, or continue without it.",
    };
  }
  if (result.errors.includes("missing structured result")) {
    return {
      kind: "no_structured_result",
      retryable: true,
      advice: "Read its summary; if the work looks done, verify it yourself. Otherwise retry once with a tighter brief.",
    };
  }
  if (TRANSIENT.test(text)) {
    return { kind: "transient", retryable: true, advice: "Retry once with the same brief." };
  }
  return {
    kind: "task",
    retryable: false,
    advice: "Read the errors and change the approach (different brief, specialist or tools) before trying again.",
  };
}

/** Assignment ids in a pending `delegate` input that have used up their attempts. */
export function exhaustedAssignments(toolInput: unknown, attempts: Readonly<Record<string, number>>): string[] {
  if (!toolInput || typeof toolInput !== "object" || !("assignments" in toolInput)) return [];
  const assignments = (toolInput as { assignments: unknown }).assignments;
  if (!Array.isArray(assignments)) return [];
  return assignments
    .map((a: unknown) => (a && typeof a === "object" && "id" in a ? String((a as { id: unknown }).id) : ""))
    .filter((id) => id !== "" && (attempts[id] ?? 0) >= MAX_ATTEMPTS_PER_ASSIGNMENT);
}

/** Assignment ids that actually started an agent in a settled `delegate` output. */
export function startedAssignmentIds(output: unknown): string[] {
  if (!output || typeof output !== "object" || !("results" in output)) return [];
  const results = (output as { results: unknown }).results;
  if (!Array.isArray(results)) return [];
  return results
    .filter((r: unknown): r is { id: string; started: boolean } =>
      Boolean(r && typeof r === "object" && "id" in r && (r as { started?: unknown }).started === true),
    )
    .map((r) => r.id);
}

export function withFailure(result: AgentResult): AgentResult {
  const failure = classifyFailure(result);
  return failure ? { ...result, failure } : result;
}
