# 0003. Dynamic agents are one role-parameterised subagent

Status: Accepted (2026-12-21)

## Context
Clara needs temporary experts (SEO auditor, security reviewer, financial modeller) without a permanent
registry entry each. eve builds subagents at build time; a root copy would inherit all root tools.

## Decision
Declare one subagent, `specialist`, with a conservative toolset (web search, web fetch, read, grep,
glob; no shell, no writes). `delegate` accepts `target: "specialist"` with a required `role`; the brief
starts with that role and its expertise. The child gets only its assignment, runs under its own token
ceiling, returns an `AgentResult`, and its session ends with the workflow run.

## Consequences
- Dynamic agents cannot change files or run code. Work that needs that goes to `developer` or
  `document-analyst`.
- If a dynamic role keeps recurring and shows value in evals, promote it to a declared specialist.
