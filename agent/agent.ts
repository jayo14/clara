import { defineAgent } from "eve";
import { DELEGATION_LIMITS } from "./lib/contracts";
import { exhaustedAssignments, MAX_ATTEMPTS_PER_ASSIGNMENT } from "./lib/failures";
import { claraModel } from "./lib/models";
import { delegationLedger, requestedAssignments } from "./lib/ledger";
import { applyAutonomy, autonomyFor } from "./lib/autonomy";
import { connectorUserId } from "./lib/connections";
import { asksBeforeComment } from "./lib/github-settings";
import { decidePermission } from "./lib/permissions";
import { wideApproval } from "./lib/wide";
import { WEB_AUTHENTICATOR } from "./lib/web-auth";

export default defineAgent({
  description: "Clara, the root orchestrator. Owns the user's objective end to end.",
  // Advanced profile: planning, orchestration and verification. Runs on the signed-in
  // user's own provider key when they saved one (ADR 0005).
  model: claraModel("advanced"),
  reasoning: "high",
  // The built-in `agent` tool would let the model spawn root copies outside Clara's
  // budgets. All spawning goes through delegate.ts and wide_run.ts (ADR 0002, 0014).
  tool: false,
  limits: {
    // Ask the user before a single session burns past these, then double each time.
    sessionUsage: ({ total, window }) => {
      const used = total.inputTokens - total.cacheReadTokens;
      const approvedAt = used - (window.inputTokens - window.cacheReadTokens);
      let next = 2_000_000;
      while (next <= approvedAt) next *= 2;
      return used >= next || (window.costUsd ?? 0) >= 10;
    },
  },
  // Applies to every call Clara makes and to local subagent sessions (ADR 0004).
  approval: async ({ toolName, toolInput, session }) => {
    if (toolName === "delegate") {
      const { spawned, attempts } = delegationLedger.get();
      const exhausted = exhaustedAssignments(toolInput, attempts ?? {});
      if (exhausted.length > 0) {
        return {
          type: "denied",
          reason: `Already ran ${exhausted.join(", ")} ${MAX_ATTEMPTS_PER_ASSIGNMENT} times. Change the approach (new id, brief or specialist), do it yourself, or tell the user what is blocked.`,
        };
      }
      const requested = requestedAssignments(toolInput);
      if (spawned + requested > DELEGATION_LIMITS.maxDelegationsPerSession) {
        return {
          type: "denied",
          reason: `Delegation budget for this session is spent (${spawned}/${DELEGATION_LIMITS.maxDelegationsPerSession} agents used). Finish the work yourself or tell the user what remains.`,
        };
      }
      // A big batch shows its plan first; the web client's "Start the run" is this approval.
      return requested >= DELEGATION_LIMITS.askToStartAt ? "user-approval" : undefined;
    }
    if (toolName === "wide_run") return wideApproval(toolInput, delegationLedger.get().wide ?? 0);
    const userId = connectorUserId(session.auth.current, WEB_AUTHENTICATOR);
    // The one external action a person can let through, for GitHub, in Connections (ADR 0012).
    if (toolName === "repo_comment" && !(await asksBeforeComment(userId)) && (await autonomyFor(userId)) === "autonomous") return undefined;
    // The user's autonomy setting can only add approvals on top of the defaults (ADR 0010).
    const base = decidePermission(toolName, toolInput);
    if (base !== undefined) return base;
    return applyAutonomy(base, toolName, await autonomyFor(userId), toolInput);
  },
});
