# 0011. The local bridge is an outbound-only CLI that enforces the person's grants on the device

Status: Accepted (2026-12-21)

## Context
Milestone 9 lets Clara work on the person's own computer (PRODUCT_SPEC §7, local workspace): files,
commands and Git, inside boundaries the person sets. SECURITY.md requires device-bound auth,
individually granted operations, and no raw shell or filesystem access. Clara runs only on eve, and
the computer is usually behind NAT, so the server can't call it.

## Decision
- **A separate app, `clara-bridge`** (`apps/bridge`). It is a TypeScript CLI bundled to one file
  with esbuild (`npm run build:bridge`) and needs Node 22 or later. It only ever connects out, to
  the Clara server's `/eve/v1/bridge/*` routes (`agent/channels/bridge.ts`, a route-only eve
  channel). There is no inbound port and no second agent runtime: the bridge runs operations, and
  Clara still thinks only in eve.
- **Device-bound auth.** Pairing works like this:
  - A signed-in person creates a one-time code in Settings → Devices. It lasts 10 minutes and is
    stored hashed.
  - `clara-bridge pair` generates an Ed25519 key pair on the computer and registers only the
    public key.

  After pairing, every request is signed over the method, path, time, nonce and body hash. The
  server rejects stale clocks (±5 minutes), reused nonces, unknown keys and revoked devices.
  Removing a device stops it at once and expires its queued work.
- **Grants live on the device.** `~/.clara-bridge/grants.json` is written only by the CLI
  (`grant`, `allow`, `revoke`). Folders are shared under a name, with separate flags for write, git
  and push. Commands are allowed as exact argv; a trailing `...` permits extra arguments. The
  device reports only names and flags to the server, never paths. The bridge re-reads grants
  before every operation and checks each one itself (`apps/bridge/src/policy.ts`):
  - Paths must stay inside the folder after `..` and symlinks are resolved.
  - Credential files (`.env*`, keys, `.ssh`, `.npmrc`, …) and `.git` internals are never read,
    listed, searched or written.
  - Commands run without a shell, with secrets removed from the environment, a 2-minute timeout,
    capped output, and the whole process group killed on timeout.
  - Writes replace a file only when the caller passes the sha256 of the version it read, so the
    person's unseen edits are never overwritten.
  - Commits include only the named files and never go to the default branch. Pushes are never
    forced and never go to the default branch, and they need the `--push` grant.
- **Operations are a closed set** (`shared/bridge/protocol.ts`):
  - Files: list, read, search and write.
  - Commands: run one granted command.
  - Git: status, diff, log, branch, commit and push.
- **Relay through eve workflow tools.** `local_files`, `local_write`, `local_run` and `local_git`
  are workflow tools. Each call works like this:
  1. It registers an eve hook (`clara-bridge:<operation id>`).
  2. It queues the operation in `bridge_operation`, idempotent per session and tool call.
  3. It waits on the hook, with a deadline, holding no compute.
  4. The bridge long-polls (up to 25 seconds), runs the operation and posts the signed result.
     The route stores the result and resumes the hook.
  5. If the deadline passes first, the operation expires so it can't run late.

  `local_devices` lists computers, whether each is online, and the shared folder names.
- **Approvals stack:**
  - The device's grants are the hard boundary.
  - The root approval policy asks before `local_git` push, at every autonomy level.
  - The person's autonomy level adds approvals for local writes and commits (supervised) and for
    commands (cautious).

## Consequences
- **Code signing:** "Signed" builds (Apple notarisation, Windows Authenticode) and installers need
  the owner's signing certificates and a release pipeline. Until then the bridge ships as an npm
  package or a single `.mjs` file. Its integrity comes from the npm registry or the repository.
- **Developer specialist:** only Clara has the local tools for now. Giving them to the developer
  specialist is the next step.
- **Pairing codes:** a code has about 40 bits of entropy and lasts 10 minutes. Rate limiting the
  pair route belongs to the milestone 10 hardening work.
- **Latency:** each operation is one round trip through Postgres, usually about a second. That's
  fine for file and Git work, but not for interactive terminals, which are out of scope.
