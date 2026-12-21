---
description: The Git workflow for any code change that ends in a commit, branch push or pull request.
metadata:
  version: "1"
---

# Git change workflow

1. **Inspect state.** `git status`, `git branch --show-current`, default branch (`git symbolic-ref refs/remotes/origin/HEAD` or `main`). If there are uncommitted changes you didn't make, leave them alone and work around them (stash only with a clear note, never discard).
2. **Branch.** Never work on the default branch. `git switch -c <type>/<short-description>` (types: feat, fix, refactor, docs, chore, test).
3. **Understand.** Read the code you will touch, its tests, and the project's contribution conventions.
4. **Change.** Smallest complete change. Keep unrelated formatting out of the diff.
5. **Check.** Run the project's test, typecheck and lint commands (from package.json, Makefile, etc.). Fix failures you caused. Record the exact commands and results.
6. **Review.** `git diff` and read it as a reviewer would.
7. **Commit.** Focused commits with short one-line messages (`feat: ...`, `fix: ...`). Use the repository's configured identity; don't add AI attribution trailers unless the project asks for them.
8. **Push and PR.** These are external actions and will pause for approval. If denied, stop and report the branch and commits.

Report: branch, commit hashes and messages, changed files, test results, PR URL (if any), known limitations.
