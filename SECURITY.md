# Clara — Security Boundaries

The model's instructions are not a security boundary. Authorization, approvals, budgets and isolation
are enforced in trusted code. This file lists each boundary, where it is enforced today, and what is
still open.

## Boundaries

| Area | Requirement | Status |
| --- | --- | --- |
| Authentication | Verified user identity on every channel | **Open.** `agent/channels/eve.ts` uses `vercelOidc()` + `localDev()` + `placeholderAuth()`; the placeholder rejects browser traffic in production. Replace with Auth.js/Clerk in milestone 4 before any public deploy. |
| Session ownership | A user can only read/continue their own sessions | **Open.** eve route auth does not enforce ownership by itself (see eve `guides/auth-and-route-protection.md`). Milestone 4. |
| Delegation | No uncontrolled spawning: depth 1, per-call and per-session caps, wall-clock and token ceilings | **Enforced** in `agent/tools/delegate.ts`, `agent/lib/policy.ts`, the root approval policy and each specialist's `limits`. |
| External actions | Sending, publishing, pushing, purchasing, deleting need approval | **Enforced** for shell commands by the root approval policy (`agent/lib/permissions.ts`). Connection tools will add `approval` per tool in milestone 5/7. |
| Destructive commands | Never run (`rm -rf /`, `mkfs`, fork bombs, `git push --force` to default branches) | **Enforced** as `denied` in the root approval policy. |
| Sandbox | Isolated execution, explicit egress | **Partial.** Each session has an eve sandbox. Egress is not yet restricted; milestone 5 sets a Vercel Sandbox allow-list (package registries, GitHub). Local just-bash has no isolation and is dev-only. |
| Connectors | Credentials scoped per user, never shown to the model | Milestone 5. Use eve connections / Vercel Connect so trusted runtime code resolves tokens by user identity. |
| Memory | Strict per-user isolation | Milestone 8. Provider must scope by authenticated principal. |
| Artifacts | Private storage, access-checked downloads | Milestone 6. |
| Local bridge | Device-bound auth, individually granted operations, no raw shell or filesystem | Milestone 9. |
| Audit | Immutable record of security-relevant events | eve session events today; export to a durable sink in milestone 10. |

## Threats designed against

Prompt injection (web pages, files, PR comments, MCP results are data, not instructions), malicious MCP
servers, compromised extensions, credential leakage, cross-user data access, SSRF (eve's `web_fetch`
checks every redirect), malicious downloads, browser session hijacking, unauthorized local execution,
duplicate external actions (idempotency keys on side-effecting tools), and unintended destructive
operations.

## Rules for contributors

- Do not loosen the root approval policy to make a test pass.
- New tools that change anything outside the sandbox must declare `approval`.
- Never pass secrets in delegation briefs; specialists receive only the assignment message.
- Report vulnerabilities privately to the repository owner, not in public issues.
