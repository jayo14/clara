# 0004. Permission tiers live in the root approval policy

Status: Accepted (2026-12-21)

## Context
eve tools run without approval when `approval` is omitted. Clara needs read/write/execute to be
autonomous and external or destructive actions to be gated, including inside specialist sessions.

## Decision
`agent/lib/permissions.ts` classifies calls (tool name + input) into `read`, `write`, `execute`,
`external`, and flags destructive shell commands. The root `defineAgent({ approval })` returns
`denied` for destructive commands, `user-approval` for external ones, and leaves the rest to each tool.
eve applies the root policy to local subagent sessions, and a subagent can only tighten it.

## Consequences
- Shell classification is pattern-based and conservative; false positives cost an approval click, not
  safety. Connection tools will declare their own `approval` as they arrive.
- User-configurable autonomy (milestone 8) will tighten, never loosen, these defaults.
