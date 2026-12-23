# 0014. Wide runs start one agent per item through `wide_run`

Status: Accepted (2026-12-23). Extends [0002](0002-single-delegate-tool.md).

## Context
"Compare these 30 tools" goes badly in one context: later items get less care, and details blur.
Manus calls its answer Wide Research: a controller splits the list, gives every item to its own agent
with a fresh context, and puts the results together. `delegate` is built for a few different jobs that
depend on each other (6 per call), not for one job repeated over a list.

## Decision
- **A second workflow tool, `wide_run`**, on Clara only. It takes one brief, 2 to 50 items and the
  columns to fill in. It is the only other way to spawn agents, and it shares the engine with
  `delegate` (`agent/lib/run-batch.ts`): pause, stop, steering, time limits and retries work the same.
- **Agents don't talk to each other.** Each gets the brief and its own item. One that fails is tried
  once more, then reported as failed; the others carry on.
- **Results are rows.** Every agent answers in the same columns. Trusted code writes them to a CSV
  artifact, and cells that a spreadsheet would run as a formula are neutralised.
- **Limits in code** (`shared/wide.ts`): 50 items a call and 200 agents a session, counted apart from
  `delegate`. From 11 items on, the person approves the list first.
- **Parallelism follows the model:** 10 at once on a paid key, 4 on a free tier, 2 on a local model.

## Consequences
- A wide run costs about as much as its number of items. The approval says how many agents it starts.
- On a free tier a long list can use up the day's requests. Items that fail for that reason are
  reported as failed, never filled in by guessing.
