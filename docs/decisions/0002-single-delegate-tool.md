# 0002. All spawning goes through one `delegate` workflow tool

Status: Accepted (2026-12-21)

## Context
eve exposes declared subagents as tools and gives the root a built-in `agent` tool that copies the root.
Used directly, the model could spawn without budgets, without dependency ordering and without a
structured result, and copies would inherit every root tool.

## Decision
- Disable the built-in `agent` tool on the root (`tool: false`).
- Mark every specialist `tool: false` so the model can't call it directly.
- Provide `delegate`, a `defineWorkflowTool` that validates an `AgentAssignment[]` batch, runs it in
  dependency waves with bounded parallelism and wall-clock timeouts, requests `AgentResult` as
  structured output, and normalises every outcome.
- Count delegations per session in `defineState`, updated from a `call.settled` hook, and deny
  `delegate` in the approval policy when the session budget is spent.

## Consequences
- Depth is fixed at 1: specialists have no spawning path.
- The workflow tool is durable: a redeploy replays finished children from recorded results.
- Changing limits is a code change in `agent/lib/contracts.ts` (`DELEGATION_LIMITS`).
