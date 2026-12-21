# Clara — Implementation Plan

Milestones are gated by exit criteria, not dates. Each feature lands as its own focused commit on a
branch, then a PR into `main`.

## Milestone 0 — Foundation and eve integration ✅ (this branch)

- `eve init` scaffold, Node 24+, TypeScript strict.
- Foundation docs: PRODUCT_SPEC, ARCHITECTURE, this plan, AGENTS, SECURITY, EVALUATIONS, ADRs.
- Vitest for unit tests, `tsc` typecheck.

**Exit:** `npm run typecheck`, `npm test` and `eve build` pass.

## Milestone 1 — Conversational Clara with bounded delegation ✅ (this branch)

| Module | Files |
| --- | --- |
| Identity and operating instructions | `agent/instructions/*.md` |
| Root config: model, limits, approval policy, built-in `agent` off | `agent/agent.ts` |
| Contracts | `agent/lib/contracts.ts` |
| Delegation policy (validation, waves, briefs) | `agent/lib/policy.ts` |
| Permission tiers | `agent/lib/permissions.ts` |
| Session ledger | `agent/lib/ledger.ts`, `agent/hooks/delegation-ledger.ts` |
| `delegate` workflow tool | `agent/tools/delegate.ts` |
| Specialists: developer, researcher, document-analyst, specialist (dynamic) | `agent/subagents/*` |
| Skills (6) | objective-planning, deliverable-verification, competitive-intelligence, cited-research-report, git-change-workflow, office-artifacts |
| Evals | `evals/*.eval.ts` |

**Exit:** Clara converses; answers simple requests alone; delegates a research objective to the
researcher and returns a verified, structured result; policy unit tests pass.

**Needs from John:** link a Vercel project (`eve link`) or set `AI_GATEWAY_API_KEY` so the agent and
evals can call models.

## Milestone 2 — Autonomous execution

- Plan object in state (`defineState`): objective, steps, status, verification criteria.
- `plan_update` tool so the task workspace can render progress from events.
- Failure classification and bounded retries for tools; replanning instructions.
- Approval UX for `external` actions verified end to end.
- Evals: recovery from a stubbed tool failure, approval pause, resume after interruption.

**Exit:** acceptance scenarios 3, 5, 6, 7.

## Milestone 3 — Specialist quality

- Per-assignment tool narrowing enforced in code (dynamic subagent definition per session).
- Specialist-specific evals (tool selection, correctness, cost).
- Conflict resolution guidance when specialists disagree.

**Exit:** scenario 4, specialist evals green.

## Milestone 4 — Web app and task workspace

- Next.js app using eve's client SDK: chat, task workspace, approvals, artifacts panel.
- Auth.js (or Clerk) replacing `placeholderAuth()`; session ownership checks.
- Postgres for users, preferences, task index (references to eve sessions only).

**Exit:** authenticated user can run a task, leave, and return to see progress. Scenario 10 for sessions.

## Milestone 5 — Cloud codebase workspace

- GitHub connection (registry first: `eve registry search github`).
- Developer flow: clone into sandbox, branch, edit, test, commit, push, open PR, watch CI.
- Sandbox network policy: allow-list registries and GitHub only.
- Default branch protection enforced in the tool layer.

**Exit:** "fix this issue" on a real repo ends with a PR URL, test results and changed files.

## Milestone 6 — Artifact engine

- DOCX, XLSX, PPTX, PDF generation in the sandbox; render-and-inspect check before delivery.
- Artifact registry with storage (Vercel Blob), versions and download links.

**Exit:** scenarios 1 and 2 with real files.

## Milestone 7 — Skills and connectors

- Gmail, Drive, Calendar, Notion, Slack connections; deferred tool discovery.
- More skills; first-party extensions.

## Milestone 8 — Memory and personalisation

- eve memory provider with per-user scoping; preference capture with provenance.

**Exit:** scenario 9 and memory half of scenario 10.

## Milestone 9 — Local execution bridge

- Separate signed TypeScript desktop app; outbound connection; individually granted capabilities.

## Milestone 10 — Expansion and hardening

- Product/UX, Brand, Growth, Project Manager specialists; schedules; extension registry; usage metering;
  observability dashboards; security review.

## Testing requirements

| Layer | Tooling | Gate |
| --- | --- | --- |
| Unit | Vitest (`tests/`) | Every PR |
| Types | `tsc` | Every PR |
| Build | `eve build` | Every PR |
| Agent behaviour | `eve eval` | Before merging agent/prompt changes |
| E2E | Playwright (from milestone 4) | Before release |
