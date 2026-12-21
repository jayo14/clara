---
description: The Git workflow for any code change that ends in a commit, branch push or pull request, including work on a GitHub repository with repo_clone, repo_push, repo_open_pr and repo_checks.
metadata:
  version: "2"
---

# Git change workflow

## On a GitHub repository

1. **Clone onto a feature branch.** `repo_clone` with the repository and a branch named `clara/<type>-<short-description>` (types: feat, fix, refactor, docs, chore, test). It returns the path (`repos/<owner>/<name>`) and the default branch. Calling it again resumes the same branch. If it says GitHub isn't connected, stop and return `blocked` with that message.
2. **Understand.** Read the README, AGENTS.md or CLAUDE.md, contribution guide, the code you will touch and its tests. Find the project's test, typecheck and lint commands.
3. **Set up.** Install dependencies with the project's own tool and lockfile (`npm ci`, `pnpm install --frozen-lockfile`, `pip install -r ...`). The sandbox reaches GitHub and package registries only.
4. **Change.** Smallest complete change. Keep unrelated formatting out of the diff.
5. **Check.** Run the tests, type checks and linters. Fix failures you caused. Record the exact commands and results. If a failure predates your change, say so with evidence (it fails on the default branch too).
6. **Review.** `git -C <path> diff` and read it as a reviewer would.
7. **Commit.** `git -C <path> add ...` and `git -C <path> commit -m "fix: ..."`: focused commits, short one-line messages. The commit identity is already set to the user's GitHub account. Don't add AI attribution trailers unless the project asks for them.
8. **Push.** `repo_push`. It pauses for the user's approval, refuses protected branches, and never force-pushes. If GitHub rejects it because the branch moved, fetch and rebase onto `origin/<branch>`, re-run the tests, then push again.
9. **Pull request.** `repo_open_pr` with a clear title and a body covering what changed and why, how you tested it (commands and results) and what's left. Open it as a draft when tests fail or the work is incomplete. It also pauses for approval.
10. **CI.** `repo_checks` reports the PR branch's checks. If a check fails because of your change, fix it, commit and push again. Pending checks are fine to report as pending.

`git push` from bash has no GitHub credentials and will fail; always use `repo_push`.

## On a local repository (no GitHub)

Same steps without the repo tools: `git status`, `git switch -c <type>/<description>` (never the default branch), change, check, review, commit.

## Report

Branch, commit hashes and messages, changed files, test commands and results, PR URL and CI state (if any), and known limitations. If an approval was denied, stop and report the branch and commits that exist.
