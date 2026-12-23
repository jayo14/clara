# eve Agent App

This project uses the eve framework: an agent is a directory of files under `agent/`, and eve compiles and runs it.

For a content-only change to the root agent's identity, purpose, tone, or response guidelines, edit its existing authored instructions. Fresh projects use `agent/instructions.md`; a project may instead use `agent/instructions.ts` or files under `agent/instructions/`. You do not need to read the framework docs for a content-only instructions change. A fresh project already has its selected model in `agent/agent.ts`; preserve that file unless the user asks to change the model.

## Read the docs before writing code

```sh
ls node_modules/eve/docs
```

Start with `docs/README.md`: it maps each task to the page that covers it. Read the relevant page before authoring tools, connections, channels, skills, subagents, schedules, or deployment; check `docs/API-INDEX.md` when you need an exact `eve/*` subpath or exported symbol instead of inspecting `node_modules/eve/dist/`. In a workspace or local package install, resolve the installed `eve` package location first. If the package docs are missing, use https://eve.dev/docs.

Use a bounded authoring loop:

1. Read the relevant page and inspect only files you will modify or need to imitate.
2. Stop discovery once the file location, imports, and definition shape are clear. Implement the smallest complete behavior the user requested.
3. Run one narrow verification. Expand investigation only when it fails or the request needs project-specific details.

Follow links or inspect public types only when the routed page leaves the task unanswered. Do not recursively glob `node_modules`, enumerate the entire docs tree, or read unrelated scaffold files when the direct path is known. Package-manager links can hide files from recursive glob tools even though direct reads work.

Keep the bundle small: import SDK clients inside the functions that use them, and keep one version of each dependency. See `docs/guides/deployment/index.md#keep-the-bundle-small`.

## Prefer an existing integration

When a task names an external product or service, search the registry before implementing its integration. For a generic capability, author a tool instead.

```sh
eve registry search <query> --json
eve registry view <item>
```

Prefer items whose `implementation` is `native`; use Chat SDK adapters when no native channel fits. `registry view` links the item's documentation.

Install without driving interactive prompts:

```sh
eve add <item> --non-interactive
```

Exit code 0 means setup completed, 1 failed, and 2 needs an answer or a prerequisite. On exit 2, run the `next.command` from the final NDJSON event. For a non-secret question, replace its `<JSON value>` answer placeholder with the answer you collected; string values need JSON quotes. Never pass a secret in `--answer`. See `docs/install-integrations.mdx` for setup prerequisites.

## Use eve for Vercel operations

Use eve to link and deploy Vercel projects:

```sh
eve link --non-interactive --project <name-or-id> [--team <team-id-or-slug>]
eve deploy --non-interactive --yes [--project <name-or-id>]
```

A setup may report `eve link` as a prerequisite; run it, then retry the continuation. When a completed setup event has `deploymentRequired: true`, run the `next` command it reports.

## Validate the change

Run the validation the task requests. When it does not establish the behavior you changed, run the narrowest relevant check.

# Clara engineering conventions

Read `ARCHITECTURE.md` before changing anything under `agent/`. Product intent lives in `PRODUCT_SPEC.md`.

## Code

- TypeScript strict. No `any` unless a comment explains why.
- Keep policy logic (budgets, permissions, dependency graphs) as pure functions in `agent/lib/` with
  unit tests in `tests/`. Tools and hooks stay thin and call into `lib/`.
- Instructions are never a security boundary. Any rule that matters is enforced in code.
- No mock implementations silently replacing real behaviour. No hardcoded credentials. No credentials
  shared across users.
- No second execution engine or hidden background worker outside eve.

## Agents

- Clara (root) is the only agent that spawns work, and only through `agent/tools/delegate.ts` and
  `agent/tools/wide_run.ts` (ADR 0014).
- A tool's input schema is one plain object at the top level. Some providers refuse a union there.
- A workflow tool's body can't import Node APIs, even indirectly. Only `npm run build` shows it.
- Every specialist under `agent/subagents/` sets `tool: false`, `defaultTools: false`, a
  `limits.sessionUsage` ceiling, and only the tool files it needs. Register its toolset in
  `SPECIALISTS` (`agent/lib/contracts.ts`).
- A new specialist must show expertise or execution value an existing one or a dynamic `specialist`
  can't provide (see PRODUCT_SPEC §4.3).

## Git

- Branch from `main`; never commit straight to `main`.
- One focused commit per feature or logical task, short one-line messages (`feat: ...`, `fix: ...`,
  `docs: ...`, `test: ...`, `chore: ...`).
- Commits are authored by the project owner's Git identity; no AI author or co-author trailers.

## Checks before a PR

```sh
npm run typecheck
npm test
npm run build
```

Run `npm run eval` for changes to instructions, skills, tools or subagents (needs model credentials).
