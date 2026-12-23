# 0016. Clara runs on free model tiers or a local model, on the person's own machine

Status: Accepted (2026-12-23). Extends [0005](0005-byok-through-eve-model-auth.md).

## Context
The owner wants a personal Clara that costs nothing to run. Free tiers exist, but they have small,
changing limits per model, and one busy minute would fail a whole run of agents.

## Decision
- **Google Gemini and OpenRouter as free providers**, with the person's own key. OpenRouter is only ever
  asked for its free router.
- **One model made of several** (`agent/lib/fallback-model.ts`). When a model is over its limit or
  overloaded, it rests for as long as the provider asked, and the call goes to the next model or the
  person's other free key. If all are resting for under a minute, the call waits. A stream that has
  started is never restarted.
- **Free never becomes paid.** A free chain never falls through to a paid key, and the person sees why
  Clara stopped when every free model is out.
- **A local model** through any OpenAI-compatible server (Ollama, LM Studio, llama.cpp). Only whoever
  runs Clara can set its address, in the environment, so no user can point the server at an internal
  host.
- **Clara's own search.** Vendor search tools aren't in the free tiers, so `search_web` uses the
  person's SearXNG, a Tavily key, or Tavily without a key.
- **Pictures are made portable** (`agent/lib/portable-images.ts`): the chat-completions API has no
  pictures in tool results, so they follow in a user message, and only the last three are kept.
- **Two commands.** `npm run setup` writes the secrets, starts Postgres and SearXNG in Docker and runs
  the migrations. `npm run clara` builds and serves the web app and the agent on this machine only.

## Consequences
- Google may use free-tier prompts to improve its products. The key page says so. A local model keeps
  prompts on the machine.
- Clara's instructions and tools are about 13,000 tokens. A local model without a GPU needs minutes to
  read them the first time.
- Free models are weaker than the paid ones at long plans. The limits and approvals don't depend on the
  model.
