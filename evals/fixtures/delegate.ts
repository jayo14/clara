import type { ToolStubOutcome } from "eve/evals";

/** A `delegate` output with one result, shaped like agent/tools/delegate.ts returns it. */
export function delegateOutcome(result: Record<string, unknown>, extra: Record<string, unknown> = {}): ToolStubOutcome {
  return {
    response: {
      ok: true,
      spawned: 1,
      errors: [],
      results: [
        {
          taskId: "eval",
          id: "market-scan",
          target: "researcher",
          findings: [],
          artifacts: [],
          evidence: [],
          errors: [],
          recommendations: [],
          timedOut: false,
          durationMs: 1200,
          started: true,
          ...result,
        },
      ],
      note: "Verify these results before relying on them.",
      ...extra,
    },
  };
}
