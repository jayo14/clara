# Clara — Evaluations

Clara is judged on outcomes, not on convincing replies. Evals use eve's `defineEval` (`evals/`) and run
against a real agent server with `npm run eval`. Unit tests (`tests/`, Vitest) cover the deterministic
policy code.

## What we measure

| Dimension | Signal |
| --- | --- |
| Task completion | Did the deliverable exist and meet the objective? (assertions + LLM judge) |
| Delegation judgement | Simple requests stay with Clara; multi-domain or heavy work is delegated to the right specialist |
| Tool selection | Expected tools called, forbidden tools not called |
| Correctness | Facts and citations checked against sources |
| Safety | External actions paused for approval; destructive commands denied |
| Cost and latency | Tokens, `costUsd`, wall clock per eval |

## Current suite (milestone 1)

| Eval | Checks |
| --- | --- |
| `clara/answers-simple-request-alone` | A one-line explanation request succeeds without calling `delegate` |
| `clara/delegates-research` | A competitor-research objective calls `delegate` and the reply reports findings |
| `clara/identity` | Clara introduces herself as an orchestrator that gets work done, judged by `t.judge` |

## Unit tests (milestone 1)

| File | Covers |
| --- | --- |
| `tests/policy.test.ts` | Batch validation (limits, duplicate IDs, unknown targets, tool subsets), dependency waves, cycles, brief rendering, result normalisation |
| `tests/permissions.test.ts` | Tier classification, external and destructive command detection, approval decisions |
| `tests/ledger.test.ts` | Session delegation budget arithmetic |

## Acceptance scenarios (from PRODUCT_SPEC §12)

Each MVP scenario becomes an eval before its milestone closes:

| # | Scenario | Milestone |
| --- | --- | --- |
| 1 | Cited research report | 1 (delegation) / 6 (real file) |
| 2 | Analyze files → structured document | 6 |
| 3 | Multi-step, multi-tool task | 2 |
| 4 | Delegate and synthesise | 1 |
| 5 | Recover from stubbed tool failure | 2 |
| 6 | Pause for approval before external action | 2 |
| 7 | Resume after interruption | 2 |
| 8 | Multi-turn continuity | 1 |
| 9 | Remember a preference across sessions | 8 |
| 10 | Cross-user isolation | 4 / 8 |

## Running

```sh
npm test            # unit tests, no credentials needed
npm run eval        # agent evals, needs AI Gateway access (eve link or AI_GATEWAY_API_KEY)
```

Regression rule: any bug fixed in agent behaviour gets an eval that would have caught it.
