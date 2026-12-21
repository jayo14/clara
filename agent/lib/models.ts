import type { LanguageModel } from "ai";
import { ConnectionAuthorizationFailedError } from "eve/connections";
import type { ConnectionPrincipal } from "eve/connections";
import { defineDynamic, defineModel } from "eve/models";
import type { DefinedModel } from "eve/models";
import type { KeyStore } from "../../shared/keys";
import { modelFor, type ModelProfile } from "../../shared/models";
import {
  platformFallbackAllowed,
  selectModelSource,
  TokenCache,
  tokenCacheKey,
} from "../../shared/model-routing";
import { PROVIDERS, type ProviderId } from "../../shared/providers";

/**
 * Per-user model resolution (ADR 0005). Each turn runs on the signed-in user's own
 * provider key when they saved one. Decrypted keys live only in getToken's return value
 * and the short in-process cache below: never in memo results, state, prompts or logs.
 */

const KEY_TTL_MS = 60_000;
const tokens = new TokenCache(KEY_TTL_MS);
let store: Promise<KeyStore> | undefined;

function keyStore(): Promise<KeyStore> {
  store ??= (async () => {
    const [{ KeyStore }, { getDb }, { keyRingFromEnv }] = await Promise.all([
      import("../../shared/keys"),
      import("../../shared/db/client"),
      import("../../shared/crypto"),
    ]);
    return new KeyStore(await getDb(), keyRingFromEnv());
  })();
  store.catch(() => {
    store = undefined;
  });
  return store;
}

const byokModels = new Map<string, DefinedModel>();

function byokModel(provider: ProviderId, profile: ModelProfile): DefinedModel {
  const cacheKey = `${provider}:${profile}`;
  const existing = byokModels.get(cacheKey);
  if (existing) return existing;

  const choice = modelFor(provider, profile);
  const model = defineModel({
    id: choice.gatewayId,
    // One credential per provider, shared by Clara and every specialist.
    authKey: `byok_${provider}`,
    auth: {
      principalType: "user",
      displayName: PROVIDERS[provider].label,
      async getToken({ principal }) {
        const userId = userIdOf(principal, provider);
        await loadFactory(provider);
        const key = tokenCacheKey(userId, provider);
        const cached = tokens.get(key);
        if (cached) return { token: cached, expiresAt: Date.now() + KEY_TTL_MS };
        const token = await (await keyStore()).reveal(userId, provider);
        if (!token) {
          throw new ConnectionAuthorizationFailedError(`byok_${provider}`, {
            reason: "no_api_key",
            retryable: false,
          });
        }
        return { token, expiresAt: tokens.set(key, token) };
      },
      evict({ principal }) {
        if (principal.type === "user") tokens.delete(tokenCacheKey(principal.id, provider));
      },
    },
    create: ({ token }) => createProviderModel(provider, choice.gatewayId, choice.nativeId, token),
  });
  byokModels.set(cacheKey, model);
  return model;
}

type ProviderModel = Exclude<LanguageModel, string>;
type ProviderFactory = (apiKey: string, gatewayId: string, nativeId: string) => ProviderModel;
const factories = new Map<ProviderId, ProviderFactory>();

/**
 * `create` is synchronous, so the provider SDK is loaded in getToken (which always runs
 * first) and kept here. Each function bundle only pays for the SDKs it actually uses.
 */
async function loadFactory(provider: ProviderId): Promise<void> {
  if (factories.has(provider)) return;
  switch (provider) {
    case "gateway": {
      const { createGateway } = await import("ai");
      factories.set(provider, (apiKey, gatewayId) => createGateway({ apiKey })(gatewayId));
      return;
    }
    case "anthropic": {
      const { createAnthropic } = await import("@ai-sdk/anthropic");
      factories.set(provider, (apiKey, _gatewayId, nativeId) => createAnthropic({ apiKey })(nativeId));
      return;
    }
    case "openai": {
      const { createOpenAI } = await import("@ai-sdk/openai");
      factories.set(provider, (apiKey, _gatewayId, nativeId) => createOpenAI({ apiKey })(nativeId));
      return;
    }
  }
}

function createProviderModel(provider: ProviderId, gatewayId: string, nativeId: string, apiKey: string): ProviderModel {
  const factory = factories.get(provider);
  if (!factory) throw new Error(`Provider SDK for ${provider} was not loaded before create().`);
  return factory(apiKey, gatewayId, nativeId);
}

function userIdOf(principal: ConnectionPrincipal, provider: ProviderId): string {
  if (principal.type !== "user") {
    throw new ConnectionAuthorizationFailedError(`byok_${provider}`, { reason: "principal_required", retryable: false });
  }
  return principal.id;
}

/** A user with no saved key and no platform fallback: the turn fails with a clear reason. */
const noKeyModel = defineModel({
  id: modelFor("gateway", "standard").gatewayId,
  authKey: "byok_missing",
  auth: {
    principalType: "user",
    displayName: "your AI provider (add an API key in Settings)",
    getToken() {
      throw new ConnectionAuthorizationFailedError("byok_missing", { reason: "no_api_key", retryable: false });
    },
  },
  create: () => {
    throw new Error("unreachable: no API key");
  },
});

/**
 * The model for an agent at a given profile. Use as `model: claraModel("advanced")`.
 * Child sessions run with the sender's auth, so specialists pick up the same user key.
 */
export function claraModel(profile: ModelProfile) {
  return defineDynamic(async (ctx) => {
    const auth = ctx.session.auth.current;
    const userId = auth?.principalType === "user" ? auth.principalId : null;

    // Memo per turn: the lookup returns only the provider ID, never key material.
    const provider = userId
      ? await ctx.memo(["clara.byok-provider", userId, ctx.turn?.id ?? null], async () =>
          (await keyStore()).activeProvider(userId),
        )
      : null;

    const source = selectModelSource({ userId, provider, fallbackAllowed: platformFallbackAllowed() });
    switch (source.kind) {
      case "byok": {
        const choice = modelFor(source.provider, profile);
        return { model: byokModel(source.provider, profile), modelContextWindowTokens: choice.contextWindowTokens };
      }
      case "platform": {
        const choice = modelFor("gateway", profile);
        return { model: choice.gatewayId, modelContextWindowTokens: choice.contextWindowTokens };
      }
      case "missing":
        return { model: noKeyModel, modelContextWindowTokens: modelFor("gateway", "standard").contextWindowTokens };
    }
  });
}
