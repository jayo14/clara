import { defineAgent } from "eve";
import { SPECIALISTS } from "../../lib/contracts";

export default defineAgent({
  description: SPECIALISTS["document-analyst"].description,
  model: "anthropic/claude-sonnet-5",
  reasoning: "medium",
  // Reached only through Clara's `delegate` tool, never called directly (ADR 0002).
  tool: false,
  // Only the tool files in ./tools; keep them in sync with SPECIALISTS["document-analyst"].tools.
  defaultTools: false,
  limits: {
    // Hard ceiling per assignment. Delegated runs can't prompt, so crossing it fails the child.
    sessionUsage: ({ total }) => total.inputTokens - total.cacheReadTokens >= 1_500_000 || (total.costUsd ?? 0) >= 3,
    sessionTimeoutMs: 24 * 60 * 60 * 1_000,
  },
});
