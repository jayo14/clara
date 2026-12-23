# Architecture decision records

One file per decision: `NNNN-short-title.md` with Status, Context, Decision, Consequences.
Supersede rather than edit an accepted ADR.

| ADR | Title | Status |
| --- | --- | --- |
| [0001](0001-eve-as-only-agent-runtime.md) | eve 1.21 is Clara's only agent runtime | Accepted |
| [0002](0002-single-delegate-tool.md) | All spawning goes through one `delegate` workflow tool | Accepted |
| [0003](0003-dynamic-agents-as-role-parameterised-subagent.md) | Dynamic agents are one role-parameterised subagent | Accepted |
| [0004](0004-permissions-in-agent-approval-policy.md) | Permission tiers live in the root approval policy | Accepted |
| [0005](0005-byok-through-eve-model-auth.md) | Bring-your-own-key runs through eve's model auth | Accepted |
| [0006](0006-better-auth-for-web-sign-in.md) | Better Auth for web sign-in, verified in the eve channel | Accepted |
| [0007](0007-codebase-workspace-with-user-github-token.md) | Codebase workspace on the user's own GitHub account | Accepted |
| [0008](0008-artifact-engine.md) | Artifacts are inspected by trusted code and stored privately | Accepted |
| [0009](0009-connectors-and-discovery.md) | Connectors are MCP connections chosen per user, discovered on demand | Accepted |
| [0010](0010-memory-projects-autonomy.md) | Memory is a Postgres-backed eve memory provider scoped to the signed-in user | Accepted |
| [0011](0011-local-bridge.md) | The local bridge is an outbound-only CLI that enforces the person's grants on the device | Accepted |
| [0012](0012-web-client-records-and-controls.md) | The web client reads small product records and controls runs through eve hooks | Accepted |
| [0013](0013-computer-the-person-can-take-over.md) | Clara's computer is a sandboxed browser the person can watch and take over | Accepted |
| [0014](0014-wide-runs.md) | Wide runs start one agent per item through `wide_run` | Accepted |
| [0015](0015-proactive-work.md) | Proactive work is scheduled chats, an inbox and optional phone notifications | Accepted |
| [0016](0016-free-and-local-models.md) | Clara runs on free model tiers or a local model, on the person's own machine | Accepted |
| [0017](0017-control-of-the-persons-computer.md) | Control of the person's computer is per app, per chat and enforced on the device | Accepted |
