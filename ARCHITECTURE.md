# Clara — Architecture

Version-specific to **eve 1.21** (see ADR 0001). When eve changes, re-check this file against
`node_modules/eve/docs/`, which is the source of truth for framework behaviour.

## 1. Shape of the system

```
User ──► web app (Next.js, apps/web) ── Better Auth sign-in, chat list, Settings → API keys
           │ same origin (withEve), session cookie
           ▼
        eve channel (agent/channels/eve.ts) ── verifies the cookie → user principal
           │
           ▼
   ┌──────────────── Clara (root eve agent) ────────────────┐
   │ instructions/   identity, autonomy, delegation, ...    │
   │ tools/          defaults (bash, files, web) + delegate │
   │ skills/         planning, verification, delegation     │
   │ hooks/          delegation ledger                      │
   │ approval policy (agent.ts) — enforced in code          │
   └──────────────┬─────────────────────────────────────────┘
                  │ delegate, wide_run (workflow tools, the ONLY ways to spawn)
     ┌────────────┼──────────────┬──────────────┐
     ▼            ▼              ▼              ▼
 developer    researcher   document-analyst  specialist (dynamic role)
 (declared subagents, tool:false, own tools/skills/limits, no nesting)
```

Clara is **one eve application**. There is no second orchestration engine, no FastAPI, no queue
workers. Everything below the channel runs inside eve's durable runtime (Vercel Workflow underneath).

## 2. Mapping the product to eve

| Product concept | eve mechanism | Where |
| --- | --- | --- |
| Clara identity and operating rules | Instructions directory | `agent/instructions/*.md` |
| Model profiles and BYOK | `claraModel(profile)`: `defineDynamic` + `defineModel` with user-scoped `auth` (ADR 0005) | `agent/lib/models.ts`, `shared/models.ts`, `shared/keys.ts` |
| Web client and sign-in | `channel/web` Next.js app, Better Auth, custom `AuthFn` (ADR 0006) | `apps/web/`, `shared/auth.ts`, `agent/lib/web-auth.ts` |
| Plan tracking | `defineState` + `plan_update` tool, rendered as a checklist in the web chat | `agent/lib/plan.ts`, `agent/tools/plan_update.ts` |
| Failure recovery | Failure classification on every `delegate` result; retry bound per assignment in the approval policy | `agent/lib/failures.ts`, `agent/agent.ts` |
| Prebuilt specialists | Declared subagents with `tool: false` | `agent/subagents/<name>/` |
| Dynamic agents | One declared `specialist` subagent whose role comes from the assignment | `agent/subagents/specialist/` |
| Delegation contract | Zod schemas, structured output via `ctx.agent(name).send(..., { outputSchema })` | `agent/lib/contracts.ts`, `agent/tools/delegate.ts` |
| Delegation policy | Pure functions, unit tested | `agent/lib/policy.ts` |
| Session delegation budget | `defineState` + `call.settled` hook + approval policy | `agent/lib/ledger.ts`, `agent/hooks/delegation-ledger.ts`, `agent/agent.ts` |
| Permission tiers / approvals | Agent-wide `approval` policy (also binds local subagents) | `agent/agent.ts`, `agent/lib/permissions.ts` |
| Skills | Markdown `SKILL.md` per agent | `agent/skills/`, `agent/subagents/*/skills/` |
| Durable tasks | eve sessions, turns and workflow tools | runtime |
| Execution environments | eve sandbox (Vercel Sandbox in prod, Docker or just-bash locally) with an egress allow-list | `agent/sandbox.ts`, `agent/subagents/*/sandbox.ts`, `agent/lib/sandbox-policy.ts` |
| Local workspace | `local_*` workflow tools wait on an eve hook while the person's `clara-bridge` runs the operation under its own grants (ADR 0011) | `agent/tools/local_*.ts`, `agent/lib/local-run.ts`, `agent/channels/bridge.ts`, `shared/bridge/`, `apps/bridge/` |
| Codebase workspace | `repo_clone` / `repo_push` / `repo_open_pr` / `repo_checks` on the user's GitHub account (ADR 0007) | `agent/tools/repo_*.ts`, `agent/lib/repo-workspace.ts`, `agent/lib/repo-shell.ts`, `shared/github.ts` |
| Connectors | eve connections (MCP / OAuth via Vercel Connect) | `agent/connections/` (milestone 5) |
| Long-term memory | eve memory slot with Clara's own provider, scoped to the web user (ADR 0010) | `agent/memory/memory.ts`, `agent/lib/memory.ts`, `shared/memory/` |
| Projects | Project instructions and project memory recalled into each project chat | `shared/projects.ts`, `agent/lib/memory.ts` |
| Configurable autonomy | User level applied after the default policy; can only add approvals | `agent/lib/autonomy.ts`, `shared/autonomy.ts`, `agent/agent.ts` |
| Evaluations | eve evals | `evals/` |

## 3. Agent hierarchy and delegation

### 3.1 Why a single `delegate` tool

eve lets a parent call declared subagents directly as tools, and gives the root a built-in `agent`
tool that spawns copies of itself. Both are convenient, but neither lets Clara enforce budgets,
concurrency, dependencies or structured results in one place. So:

- The built-in `agent` tool is **disabled** on the root (`tool: false` in `agent/agent.ts`).
- Every specialist sets `tool: false`, so the model cannot call them directly.
- `wide_run` repeats one job over a list, one agent per item, on the same engine (ADR 0014).
- Otherwise the only way to spawn work is `delegate`, a `defineWorkflowTool` that reaches specialists with
  `ctx.agent(name)`.

### 3.2 The contract

`AgentAssignment` (model input) → validated → sent as a brief → child replies with `outputSchema:
AgentResult` → returned to Clara. Definitions live in `agent/lib/contracts.ts`. They follow the spec's
interfaces; `taskId`/`parentTaskId` are generated by Clara's tool rather than the model, and
`allowedTools` is checked against the target's registered toolset.

### 3.3 Enforcement points

| Rule | Enforced by |
| --- | --- |
| Depth = 1 (specialists cannot spawn) | Specialists have no `subagents/`, the `agent` tool is root-only and disabled, `delegate` exists only on the root |
| Max assignments per call, max parallelism | `validateBatch` in `delegate` before any child starts |
| Max delegations per session | Approval policy denies `delegate` when the ledger would overflow; ledger updated by a `call.settled` hook |
| Per-assignment wall clock | `Promise.race` with durable `sleep`; the child session is cancelled when the run ends |
| Per-child token/cost ceiling | `limits.sessionUsage` on each specialist |
| Dependencies | `planWaves` topological sort; cycles and unknown IDs are rejected; a failed dependency blocks its dependents |
| Allowed tools | Must be a subset of the target's registered toolset (`SPECIALISTS` registry) |
| External side effects | Agent-wide approval policy (applies to subagent sessions as well) |

The model's instructions describe these rules, but instructions are never the boundary. Every rule
above is code.

### 3.4 Execution of one `delegate` call

1. Validate the batch (counts, IDs, budgets, tools, dependency graph). Invalid → structured error, nothing runs.
2. Compute waves. Each wave runs in parallel, chunked to `maxParallel`.
3. For each assignment, build the brief: objective, expected output, context, constraints, budget and the
   summaries of completed dependencies.
4. `ctx.agent(target).send(brief, { outputSchema: AgentResultSchema, signal })`, raced against `sleep(maxDurationMs)`.
5. Normalise every outcome into an `AgentResult` (completed, failed, blocked, timed out).
6. Return all results. Clara verifies and synthesises; specialists never talk to the user.

While a batch runs, the person can pause or stop it, write to one agent, or hold one that hasn't
started: `agent/channels/runs.ts` checks the owner and wakes the workflow's hook (ADR 0012).

Because `delegate` is a workflow tool, a crash or redeploy mid-delegation replays from recorded steps
instead of re-spawning finished children.

## 4. Permissions

`agent/lib/permissions.ts` classifies a tool call into a tier (`read`, `write`, `execute`, `external`)
and, for shell commands, recognises external or destructive operations (`git push`, `npm publish`,
`gh pr create`, `curl -X POST`, `rm -rf /`, ...). The root `approval` policy:

- denies destructive commands outright,
- requires user approval for `external` actions,
- asks for every command on the person's own computer except plain listings, and every time Clara wants
  control of its screen (ADR 0017),
- leaves read/write/execute inside the sandbox autonomous.

eve applies the root policy to local subagent sessions too, and a subagent can only tighten it.

## 5. State and persistence

| Data | Owner |
| --- | --- |
| Sessions, turns, tool calls, child sessions, workflow checkpoints | eve |
| Delegation ledger (per session) | eve `defineState` |
| Current plan (per session) | eve `defineState` (`clara.plan`) |
| Users, auth sessions, encrypted provider keys, preferences, chat index | Application DB (Postgres via Drizzle, `shared/db/`) |
| Connector grants (Google) | Application DB (Better Auth `account`, encrypted tokens) |
| Connector grants (Notion, Slack) | Vercel Connect |
| Task status, delegated jobs, branch diffs, canvas items, calendar items | Application DB (`chat`, `agent_run`, `repo_change`, `design_item`, `schedule_item`), written by the agent for the web client (ADR 0012) |
| Hat settings, per-app permissions, share links | Application DB (`hat_setting`, `connection_setting`, `share_link`) (ADR 0012) |
| Clara's browser: address, steps, latest frame | Application DB (`computer_session`) (ADR 0013) |
| Artifact registry (versions, inspection, owner) | Application DB (`artifact`) |
| Artifact bytes | Private Vercel Blob; `artifact_content` table in local development (ADR 0008) |
| Inbox and routines | Application DB (`notification`, `schedule_item.repeat`/`routine`, `user_settings.push_topic`) (ADR 0015) |
| Paired devices, pairing codes, bridge operations and results | Application DB (`bridge_device`, `bridge_pairing`, `bridge_nonce`, `bridge_operation`); grants stay on the device (ADR 0011) |
| Long-term memory, projects, autonomy level | Application DB (`memory_item`, `project`, `chat.project_id`, `user_settings.autonomy`), read by the eve memory provider (ADR 0010) |

Clara never keeps a second copy of execution state. The product database stores references to eve
sessions and ingests eve events idempotently by event ID (the legacy JSONL/DB drift is not repeated).

## 6. Security posture (summary; details in SECURITY.md)

- The eve channel authenticates web users from their Better Auth session; eve's session membership
  keeps each conversation to the person who started it.
- Provider keys are encrypted per user and resolved only inside the model's `getToken`.
- Credentials are resolved by trusted runtime code, never placed in prompts.
- Fetched content (web pages, files, PR comments) is data, not instructions.

## 7. Models

Each agent asks for a logical profile; `shared/models.ts` maps it per provider. The provider is the
signed-in user's active key (their preference, else AI Gateway, Anthropic, OpenAI in that order).

| Profile | Use | AI Gateway / Anthropic | OpenAI |
| --- | --- | --- | --- |
| Advanced | Clara orchestration, developer work | `anthropic/claude-opus-5.5` | `gpt-6-sol` |
| Standard | Research, documents, dynamic specialists | `anthropic/claude-sonnet-5` | `gpt-6-luna` |

Free choices (ADR 0016): Google Gemini and OpenRouter keys run through a chain that moves to the next free
model when one is over its limit; `CLARA_LOCAL_MODEL_URL` runs everything on a local server. Both use
Clara's own `search_web`.

Changing a model never requires changing tools, skills or the app.

## 8. Execution environments

| Environment | Status |
| --- | --- |
| eve sandbox per session (bash, files) | Available now (just-bash locally, Docker if running, Vercel Sandbox when deployed) |
| GitHub cloud workspace (clone, branch, PR) | Available: repo tools in the session sandbox, the user's GitHub account, approvals on push and PR |
| Browser automation | Available: the `operator` specialist's `computer` tool in its own sandbox, on Vercel Sandbox or Docker (ADR 0013) |
| Local bridge | `clara-bridge` CLI on the person's computer, outbound-only, signed requests, grants enforced on the device; Clara reaches it through `local_*` workflow tools (ADR 0011). A shell and screen control are separate grants (ADR 0017) |
| One machine | `npm run clara`: `next start` with the built agent beside it, Postgres and SearXNG in Docker (`compose.yaml`) |

The developer capability set is defined once; cloud and local environments are adapters behind it.

## 9. Repository layout

```
agent/
  agent.ts                 root config: model, limits, approval, built-in agent tool off
  instructions/            Clara's operating instructions (alphabetical order matters)
  lib/                     contracts, policy, permissions, ledger, failures, plan, models, web auth
  tools/delegate.ts        agents for different jobs
  tools/wide_run.ts        one agent per item
  tools/plan_update.ts     records the plan the web client shows
  tools/publish_artifact.ts  the only way a file reaches the user (inspect, store, version)
  tools/capabilities.ts    what is connected and usable for this person
  connections/workspace.ts per-user MCP connections: Gmail, Drive, Calendar, Notion, Slack (ADR 0009)
  hooks/                   delegation ledger hook
  skills/                  root skills
  subagents/<name>/        agent.ts, instructions.md, tools/, skills/
  channels/eve.ts          HTTP channel + auth
  channels/runs.ts         run controls and browser takeover for the web client (ADR 0012, 0013)
  schedules/due-work.ts    starts the work a person scheduled
apps/web/                  Next.js web client (tasks, work views, agents, workspace, connections, schedules, settings)
shared/                    code used by both: auth, crypto, db schema, key store, providers, models, artifacts
drizzle/                   SQL migrations
evals/                     eve evals (agent behaviour)
tests/                     vitest unit tests (policy and permissions)
docs/decisions/            ADRs
```
