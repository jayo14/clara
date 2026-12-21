---
description: Verify that an objective was actually achieved before reporting it as done, including results returned by specialists.
metadata:
  version: "1"
---

# Deliverable verification

Run this before telling the person something is done.

## Check each deliverable

| Deliverable | Check |
| --- | --- |
| File (doc, sheet, deck, PDF) | It exists at the stated path, opens or parses, and contains the requested sections, not placeholders |
| Code change | Diff matches the objective; tests/typecheck/lint ran and passed (exact command and result); nothing unrelated changed |
| PR or branch | URL or name exists; base branch is not modified directly |
| Research | Key claims have sources; dates are current enough; uncertain claims are labelled |
| Numbers | Totals reconcile; units and periods are stated |

## Check specialist results

- `completed` is a claim. Confirm the artifacts and evidence it lists actually exist and support the summary.
- If two specialists disagree, resolve it with evidence or say plainly that it is unresolved.
- If a result is `failed`, `blocked` or timed out, decide: retry with a narrower assignment, do it yourself, or report the gap.

## Report honestly

Separate what is **done and verified**, what is **done but unverified** (and why), and what is **not done**. Never round "attempted" up to "completed".
