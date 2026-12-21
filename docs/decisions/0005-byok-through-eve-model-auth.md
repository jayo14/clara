# 0005. Bring-your-own-key runs through eve's model auth

Status: Accepted (2026-12-21)

## Context
Clara should run on each person's own model provider account, not on one shared AI Gateway key.
Keys must stay out of prompts, state, logs and the browser, and the choice must also apply to every
specialist Clara starts.

## Decision
- Users save keys for Vercel AI Gateway, Anthropic or OpenAI in Settings → API keys. Each key is
  checked with one read-only call to the provider, then sealed with AES-256-GCM
  (`shared/crypto.ts`) under a versioned key ring from `CLARA_KEY_ENCRYPTION_KEY`, with the user id
  and provider as associated data. Only the last four characters are kept in clear.
- Every agent's `model` is `claraModel(profile)` (`agent/lib/models.ts`): a `defineDynamic` that
  picks the user's active provider and returns a `defineModel` whose `auth` has
  `principalType: "user"` and a `getToken` that decrypts the key. `create` builds the provider model
  (`createGateway`, `createAnthropic` or `createOpenAI`). The memo holds only the provider id.
- Child sessions run with the sender's auth, so specialists use the same key without extra wiring.
- Without a key, a user runs on the platform credential only when `CLARA_PLATFORM_KEY_FALLBACK`
  allows it (default: everywhere but Vercel production). Otherwise the turn fails with
  `MODEL_AUTHORIZATION_FAILED` and the web app points to Settings.

## Consequences
- eve handles 401s: it evicts the cached token, retries once, then fails the turn without ending the
  session. The decrypted key lives only in `getToken`'s result and a 60-second in-process cache.
- Model profiles per provider live in `shared/models.ts`; adding a provider is a table entry, an SDK
  factory and a key check.
- Rotating `CLARA_KEY_ENCRYPTION_KEY` keeps old ciphertexts readable through
  `CLARA_KEY_ENCRYPTION_KEY_PREVIOUS`; a re-encryption job is still to write.
