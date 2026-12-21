# 0010. Memory is a Postgres-backed eve memory provider scoped to the signed-in user

Status: Accepted (2026-12-21)

## Context
Milestone 8 adds personalisation (PRODUCT_SPEC §5 and §10): Clara should remember a person's
preferences across chats, carry project context between related chats, and let the person choose
how much she does before asking. Memory must be structured, keep provenance, separate facts from
assumptions, respect requests to forget, and never leak across users. Transcripts are not memory.
eve 1.21 has memory slots (`agent/memory/<slot>.ts`) with pluggable providers. A provider has
`recall`, optional `capture`, and `tools`, and eve resolves the scope from trusted sign-in.

## Decision
- **One slot, our own provider.** `agent/memory/memory.ts` binds `claraMemory()`
  (`agent/lib/memory.ts`) with a fixed namespace (`clara-memory-v1`, so memory survives redeploys)
  and `supersede: "append"`. Rewriting earlier recalled context breaks signed thinking on Anthropic
  models (eve 1.22 docs).
- **Scope is the web user id.** The scope function returns the principal id only for Clara web
  sign-ins (`clara-web`) and `null` for everyone else, so eve turns memory off for local, service
  and scheduled callers. The provider reads the owner from the resolved scope and never from model
  input. The tools are bound to that owner when they're created.
- **Store:** the `memory_item` table in Clara's Postgres. Each item is one short statement (≤500
  characters) with these fields:
  - `kind`: preference, fact or assumption.
  - `scope`: personal or project, with `project_id`.
  - `source`: user-stated, inferred or settings.
  - The chat it came from.
  - An idempotency key (session plus tool call).

  Every query filters on `owner_id`. Project items also need the chat and the project to belong
  to the same owner.
- **Rules in code** (`shared/memory/rules.ts`): content is normalised, and anything that looks like
  a password, key, token, one-time code, private key or card number (Luhn-checked) is refused. A
  user can keep at most 200 items. Recall shows the newest 40 items, says when there are more, and
  `memory__search` reaches the rest.
- **Explicit capture only.** Clara saves through `memory__remember` when the person states
  something lasting. She saves her own inferences as `assumption`, which the recall block marks as
  unconfirmed. There is no `capture` handler, so nothing is extracted from transcripts
  automatically. `memory__forget` and Settings → Memory handle deletion, and a person can correct,
  confirm, add or wipe everything there.
- **Recall:** two keyed, user-role messages each turn:
  - `clara-memory`: grouped by kind and labelled as data, not instructions.
  - `clara-project`: the project's instructions.
- **Projects:** a `project` table (name, instructions) and `chat.project_id`. A chat can be started
  in a project (`/s?project=<id>`) or moved into one from the chat list. Deleting a project deletes
  its project memory and keeps its chats.
- **Autonomy:** `user_settings.autonomy` holds autonomous (the default), cautious or supervised.
  `applyAutonomy` (`agent/lib/autonomy.ts`) runs after `decidePermission` in the root approval
  policy:
  - It can only add `user-approval`: cautious covers commands; supervised covers writes, clones,
    connector drafts and commands.
  - Denials and external approvals are never loosened.
  - Bookkeeping tools (plan, capabilities, delegate, publish, memory) never ask.
  - Specialists' calls go through the same policy.
  - If the lookup fails, the policy falls back to supervised.

## Consequences
- Memory is per database, so preview deployments that share production's database share memory.
  Use separate databases per environment.
- A new chat started in a project gets its project context once the web app records the chat.
  Normally that happens before the first model call, and it always holds by the second turn.
- Search is keyword-only. Semantic recall (pgvector) can be added behind the same provider if
  people keep many memories.
- Agent evals run without a web sign-in, so memory is off in them. Scenarios 9 and 10 are covered
  deterministically in `tests/memory-provider.test.ts` and `tests/memory-store.test.ts`. A
  model-backed memory eval needs a signed-in eval caller.
