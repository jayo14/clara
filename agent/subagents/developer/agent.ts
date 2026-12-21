import { defineAgent } from "eve";
import { SPECIALISTS } from "../../lib/contracts";
import { claraModel } from "../../lib/models";

export default defineAgent({
  description: SPECIALISTS["developer"].description,
  // Same user key as Clara: child sessions run with the sender's auth.
  model: claraModel("advanced"),
  reasoning: "high",
  // Reached only through Clara's `delegate` tool, never called directly (ADR 0002).
  tool: false,
  // Only the tool files in ./tools; keep them in sync with SPECIALISTS["developer"].tools.
  defaultTools: false,
  limits: {
    // Hard ceiling per assignment. Delegated runs can't prompt, so crossing it fails the child.
    sessionUsage: ({ total }) => total.inputTokens - total.cacheReadTokens >= 3_000_000 || (total.costUsd ?? 0) >= 6,
    sessionTimeoutMs: 24 * 60 * 60 * 1_000,
  },
});
