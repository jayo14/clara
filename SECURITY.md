# Clara — Security Boundaries

The model's instructions are not a security boundary. Authorization, approvals, budgets and isolation
are enforced in trusted code. This file lists each boundary, where it is enforced today, and what is
still open.

## Boundaries

| Area | Requirement | Status |
| --- | --- | --- |
| Authentication | Verified user identity on every channel | **Enforced** for the web app (ADR 0006). Better Auth sessions; the eve channel verifies the session cookie first (`agent/lib/web-auth.ts`), then `vercelOidc()` for Vercel callers, then `localDev()` (development only). Unauthenticated production requests get `401`. |
| Session ownership | A user can only read/continue their own sessions | **Enforced** by eve session membership: every `/eve/v1/session/:id` route serves only the principal that created the session (`404`/`409` otherwise). The chat list only shows rows the signed-in user owns. |
| Delegation | No uncontrolled spawning: depth 1, per-call and per-session caps, per-assignment retry bound, wall-clock and token ceilings | **Enforced** in `agent/tools/delegate.ts`, `agent/lib/policy.ts`, `agent/lib/failures.ts`, the root approval policy and each specialist's `limits`. |
| External actions | Sending, publishing, pushing, purchasing, deleting need approval | **Enforced** by the root approval policy (`agent/lib/permissions.ts`) for shell commands, repository pushes and pull requests, and connector tools that leave the account. |
| Destructive commands | Never run (`rm -rf /`, `mkfs`, fork bombs, `git push --force` to default branches) | **Enforced** as `denied` in the root approval policy. |
| Sandbox | Isolated execution, explicit egress | **Enforced on Vercel Sandbox:** egress limited to GitHub and package registries (`agent/lib/sandbox-policy.ts`) for Clara, the developer and the document analyst. On the person's own machine, Docker isolates files and processes but can't limit hosts: the sandbox reaches the internet unless `CLARA_SANDBOX_NETWORK=off` closes it. Local just-bash has no isolation and is for development only. |
| Model provider keys (BYOK) | Per-user, encrypted at rest, never shown to the model, the browser or logs | **Enforced** (ADR 0005). AES-256-GCM with a versioned key ring (`CLARA_KEY_ENCRYPTION_KEY`) and user+provider bound as associated data; only the last 4 characters are stored in clear. Keys are verified with the provider before saving, decrypted only in the model's `getToken`, and cached in process for 60 s. Server actions re-check the signed-in user and return metadata only. |
| GitHub (codebase workspace) | Per-user access, no writes to default branches, approval before anything leaves the sandbox | **Enforced** (ADR 0007). The user's own OAuth token, encrypted at rest by Better Auth. `agent/lib/repo-workspace.ts` refuses protected branches, force-pushes and rewritten remotes; `repo_push` and `repo_open_pr` need approval. A person can limit Clara to chosen repositories, checked by every repository tool (ADR 0012). On Vercel the token is added at the sandbox firewall for one command; locally it goes to one `git` process via environment. Tool output is scrubbed of the token. |
| Connectors | Credentials scoped per user, never shown to the model; approval before anything leaves the account | **Enforced** (ADR 0009). Gmail, Drive and Calendar use the person's own Google grant (Better Auth, encrypted, refreshed), Notion and Slack use Vercel Connect per user; eve resolves tokens in trusted code, so they never enter the conversation. Connections are offered only to signed-in web users and only for services they connected. Sending, posting, creating, updating, sharing, deleting and unrecognised connector tools need approval, enforced in each connection and in the root approval policy. Connector content is treated as data, not instructions. |
| Memory | Strict per-user isolation; no secrets; the user can see, correct and delete everything | **Enforced** (ADR 0010). The eve memory scope is the signed-in web user's id (memory is off for every other caller); the provider and its tools take the owner from that scope, never from model input, and every query filters on owner. Project memory also requires the chat and project to share the owner. Passwords, keys, tokens, one-time codes and card numbers are refused in code. Recalled memory is labelled as data, not instructions. Settings → Memory lists, edits and deletes items. |
| Autonomy settings | A user can tighten approvals, never loosen them | **Enforced** in the root approval policy (`agent/lib/autonomy.ts`): the level only adds approvals after the default rules, denials and external approvals always stand, and a failed lookup falls back to the strictest level. |
| Artifacts | Private storage, access-checked downloads, no file that isn't what it claims | **Enforced** (ADR 0008). Bytes live in private Vercel Blob (Postgres locally) and are only reachable through `/api/artifacts/:id/download`, which checks the owner. `publish_artifact` inspects every file in trusted code with zip-bomb and size limits and rejects mismatched types, corrupt or encrypted files and macro-enabled Office packages. HTML and SVG are not publishable; text is never served as HTML; downloads send `nosniff` and a sandboxing CSP. |
| Run controls and shares | Only the owner steers a run; a link shows one thing | **Enforced** (ADR 0012). The run and computer routes check the web session and that the caller owns the task. Share links are random tokens stored as hashes, read-only, limited to one file or canvas, expire after 7 days and can be turned off. Canvas frames render without scripts in a sandboxed iframe. |
| Clara's browser | No credentials typed by the model; nothing committed without approval | **Enforced** (ADR 0013). Trusted code reads each element from the live page: passwords, codes, payment fields and sign-in are refused and handed to the person, and committing actions always ask. What a person types while driving is encrypted before it enters eve's log. The browser has its own sandbox with no repository or file access, and opens public addresses only. |
| Local bridge | Device-bound auth, individually granted operations, no raw filesystem | **Enforced** (ADR 0011). Pairing needs a one-time code from a signed-in person; the device keeps an Ed25519 key and signs every request (time-bounded, single-use nonce); removal revokes at once. The device enforces its own grants (named folders, write/git/push flags, exact-argv commands) on every operation: paths stay inside the folder after symlinks, credential files and `.git` internals are never shared, commands run without a shell (unless the folder was shared with `--shell`, below) and with secrets stripped from the environment, writes need the hash of the version read, commits and pushes never touch the default branch, and pushes need approval. Grants never leave the device except as names and flags. Release signing of the bridge binary is pending (needs the owner's certificates). |
| Shell on the person's computer | Nothing beyond listing runs without them | **Enforced** (ADR 0017). Needs a `--shell` grant on the device. Every command except a single plain listing asks, at every autonomy level; destructive ones are denied by the policy and again by the bridge. A shell is **not** confined to its folder. |
| Screen control | Only allowed apps, only while approved | **Enforced on the device** (ADR 0017): per-app grants, a time-limited session per chat that always asks, pictures of the front window only if its app is allowed, checks before every step, and a stop when the person moves the mouse. **Not enforceable:** whether a click in a desktop app commits something, which rests on Clara's own description. |
| Wide runs | Bounded cost | **Enforced** (ADR 0014): 50 items a call, 200 agents a session, approval from 11 items. |
| Work Clara starts | Same approvals as when asked | **Enforced** (ADR 0015): scheduled turns use the root approval policy. Phone notifications carry a title and a short line only; an ntfy topic is as private as its name. |
| Free and local models | Free never spends money; no internal addresses from users | **Enforced** (ADR 0016): free chains hold free keys only, and a local model's address comes from the environment. |
| Personal instance | Only the owner has an account | `CLARA_OWNER_EMAILS` limits who can create one. `npm run clara` listens on this machine only unless `CLARA_HOST` says otherwise. |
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
- Never log, return or memoize a decrypted provider key. Only `KeyStore.reveal` decrypts, and only `agent/lib/models.ts` calls it.
- Eval tool stubs are granted only to `localDev()` callers, which eve rejects in production.
- Report vulnerabilities privately to the repository owner, not in public issues.
