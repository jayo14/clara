# 0007. Codebase workspace on the user's own GitHub account

Status: Accepted (2026-12-21)

## Context
Milestone 5: "fix this issue" on a real repository should end with a pull request, test results and
changed files, without Clara ever touching a default branch. eve offers `eve/extensions/git`, which
brokers GitHub tokens through Vercel Connect and the Vercel Sandbox firewall. Clara already has
Better Auth sign-in with GitHub (ADR 0006), and needs a path that also works before a Vercel Connect
connector exists.

## Decision
- People connect GitHub in Settings → GitHub (Better Auth `linkSocial`, scopes `read:user`,
  `user:email`, `repo`). Better Auth stores the OAuth token encrypted (`encryptOAuthTokens`).
- Four tools, used by Clara and the developer specialist: `repo_clone`, `repo_push`,
  `repo_open_pr`, `repo_checks` (`agent/tools/`, logic in `agent/lib/repo-workspace.ts`).
- Branch protection is enforced in that code: the work branch can't be the default branch, `main`,
  `master`, `develop`, `trunk`, `production`, `release/*`; pushes never use `--force`; the push target
  is checked against the clone's raw origin and push URLs.
- `repo_push` and `repo_open_pr` are `external` in the root approval policy, so they always wait for
  the user, including inside delegated runs (eve relays a child's approval to the parent session).
- Credential delivery: on Vercel Sandbox, a firewall lease adds the header to `github.com` requests
  for one command and then restores the base policy, so the token never enters the sandbox. On
  Docker or other local providers, the header goes to that one `git` process through `GIT_CONFIG_*`
  environment variables. Outputs are scrubbed of the token in both cases.
- Sandbox egress (Vercel Sandbox) is limited to GitHub and package registries.
- Commits are authored as the user's GitHub noreply identity.

## Consequences
- No Vercel Connect connector or GitHub App is needed to start. Moving to `eve/extensions/git`
  with `principalType: "user"` later is a swap of the credential source and the shell.
- The OAuth `repo` scope reaches every repository the person can access; the approval on push and
  PR is the control. A GitHub App with per-repository installs is the planned tightening.
- In local development without a firewall, another process in the same sandbox could read the
  per-command environment while `git` runs. Production uses the firewall lease.
- `git push` from `bash` has no credentials, so the model can't bypass `repo_push`.
