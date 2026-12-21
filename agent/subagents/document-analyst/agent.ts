import { defineAgent } from "eve";
import { SPECIALISTS } from "../../lib/contracts";
import { claraModel } from "../../lib/models";

export default defineAgent({
  description: SPECIALISTS["document-analyst"].description,
  // Same user key as Clara: child sessions run with the sender's auth.
  model: claraModel("standard"),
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
