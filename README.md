# Clara

Clara is a general-purpose autonomous AI operator built on [eve](https://eve.dev). Give her an
objective; she plans the work, brings in specialist agents when they help, does the work, verifies it
and reports what was actually delivered.

**One orchestrator. An elastic multi-agent workforce. An extensible capability ecosystem. Multiple
execution environments. Real deliverables.**

| Read | For |
| --- | --- |
| [PRODUCT_SPEC.md](PRODUCT_SPEC.md) | Vision, agent model, autonomy, MVP and acceptance scenarios |
| [ARCHITECTURE.md](ARCHITECTURE.md) | How Clara maps onto eve, delegation, permissions, persistence |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Milestones, modules and exit criteria |
| [AGENTS.md](AGENTS.md) | eve authoring rules and Clara engineering conventions |
| [SECURITY.md](SECURITY.md) | Security boundaries and their status |
| [EVALUATIONS.md](EVALUATIONS.md) | Evals, unit tests and acceptance scenarios |
| [docs/decisions/](docs/decisions/) | Architecture decision records |

## What works today (milestone 1)

- **Clara (root agent):** identity and operating instructions, planning and verification skills,
  built-in sandbox tools (bash, files, web search/fetch).
- **Bounded delegation:** the `delegate` workflow tool is the only way to spawn agents. It validates
  assignments, runs them in dependency waves (max 3 in parallel, 6 per call, 20 per session), applies
  time budgets, and returns one structured `AgentResult` per assignment. Failed dependencies block
  their dependents.
- **Specialists:** `developer`, `researcher`, `document-analyst`, plus `specialist`, a read-only dynamic
  agent whose role (SEO auditor, security reviewer, ...) is set per assignment. Specialists can't
  spawn agents and each has its own tools, skills and token/cost ceiling.
- **Permissions:** external shell actions (`git push`, `gh pr create`, `npm publish`, POSTs, deploys,
  ssh) pause for approval; destructive commands are denied. Enforced in code for Clara and every
  specialist.

Verified locally with eve 1.21 using scripted mock models: a 4-assignment batch ran two waves, passed
the researcher's result to the document-analyst, normalised a specialist that returned invalid output
into a `failed` result, and blocked the developer task that depended on it; `git push` paused with an
approval prompt while `echo` ran directly.

## Getting started

Requires Node.js 24+.

```bash
npm install
eve link            # link a Vercel project and pull AI Gateway credentials (or set AI_GATEWAY_API_KEY)
npm run dev         # eve dev: terminal REPL with Clara
```

Checks:

```bash
npm run typecheck
npm test            # unit tests for delegation policy, permissions, registry
npm run build       # eve build
npm run eval        # agent evals (needs model credentials)
```

Deploy with `eve deploy`. Before any public deployment, replace `placeholderAuth()` in
`agent/channels/eve.ts` with a real identity provider and add session ownership checks (see
SECURITY.md).

## Layout

```
agent/
  agent.ts               root config: model, limits, approval policy
  instructions/          Clara's operating instructions
  lib/                   contracts, policy, permissions, ledger
  tools/delegate.ts      the only way to spawn agents
  hooks/                 delegation ledger
  skills/                objective-planning, deliverable-verification
  subagents/             developer, researcher, document-analyst, specialist
evals/                   eve evals
tests/                   vitest unit tests
docs/decisions/          ADRs
```
