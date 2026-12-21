# 0001. eve 1.21 is Clara's only agent runtime

Status: Accepted (2026-12-21)

## Context
The legacy Clara mixed a custom orchestrator, JSONL logs and a database that drifted apart. The new
Clara needs durable sessions, subagents, skills, connections, approvals, sandboxes and schedules.
eve 1.21 provides all of these as files under `agent/`.

## Decision
Clara is one eve application, scaffolded with `eve init`. No FastAPI, Redis, Celery, Kubernetes or
second orchestration framework. Postgres, auth and object storage are supporting infrastructure, not
agent backends. The installed `node_modules/eve/docs/` is the source of truth for framework APIs.

## Consequences
- Node.js 24+ is required (eve's engine constraint; the scaffold pins `26.x` for deploys).
- Clara still owns its policies, registry, task experience, artifact lifecycle, Git workflow and
  security enforcement; eve does not provide those product semantics.
- Upgrading eve means re-reading the changed docs and re-running evals.
