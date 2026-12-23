import { createHash } from "node:crypto";
import type { LanguageModel } from "ai";
import { ConnectionAuthorizationFailedError } from "eve/connections";
import type { ConnectionPrincipal } from "eve/connections";
import { defineDynamic, defineModel } from "eve/models";
import type { DefinedModel } from "eve/models";
import type { KeyStore } from "../../shared/keys";
import { localModelFromEnv, type LocalModelConfig, modelFor, type ModelProfile } from "../../shared/models";
import {
  hasNativeSearch,
  type ModelSource,
  platformFallbackAllowed,
  selectModelSource,
  TokenCache,
  tokenCacheKey,
} from "../../shared/model-routing";
import { FREE_PROVIDERS, type FreeProviderId, isFreeProvider, PROVIDERS, type ProviderId } from "../../shared/providers";
import { type FallbackCandidate, fallbackModel } from "./fallback-model";
import { patientFetch } from "./patient-fetch";
import { withPortableImages } from "./portable-images";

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
        const token = await credentialFor(userId, provider);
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
    create: ({ token }) => createProviderModel(provider, profile, token),
  });
  byokModels.set(cacheKey, model);
  return model;
}

/**
 * The key a model call runs on. For a free provider this also carries the person's other free keys,
 * so a call can move on when one is over its limit. Paid keys are never added.
 */
async function credentialFor(userId: string, provider: ProviderId): Promise<string | null> {
  const keys = await keyStore();
  if (!isFreeProvider(provider)) return keys.reveal(userId, provider);
  const saved = new Set((await keys.list(userId)).map((k) => k.provider));
  if (!saved.has(provider)) return null;
  const order = [provider, ...FREE_PROVIDERS.filter((p) => p !== provider && saved.has(p))];
  const found = await Promise.all(order.map(async (p) => [p, await keys.reveal(userId, p)] as const));
  return JSON.stringify(found.filter(([, key]) => key !== null));
}

type ProviderModel = Exclude<LanguageModel, string>;
type ProviderFactory = (apiKey: string, gatewayId: string, nativeId: string, profile: ModelProfile) => ProviderModel;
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
    case "google":
    case "openrouter": {
      const [{ createGoogleGenerativeAI }, { createOpenAICompatible }] = await Promise.all([
        import("@ai-sdk/google"),
        import("@ai-sdk/openai-compatible"),
      ]);
      const build = (from: FreeProviderId, apiKey: string, id: string) =>
        from === "google"
          ? withPortableImages(createGoogleGenerativeAI({ apiKey })(id), { vision: true, inToolResults: true })
          : withPortableImages(createOpenAICompatible({ name: "openrouter", baseURL: "https://openrouter.ai/api/v1", apiKey, includeUsage: true })(id), { vision: true });
      factories.set(provider, (credential, _gatewayId, _nativeId, profile) => {
        const keys = JSON.parse(credential) as [FreeProviderId, string][];
        // eve picks vendor-hosted tools by provider name. Google's search isn't in the free tier, so
        // the chain goes by its own name and Clara's own search tool takes over (lib/search.ts).
        return fallbackModel("clara-free", freeChain(keys, profile, build));
      });
      return;
    }
  }
}

function freeChain(
  keys: readonly (readonly [FreeProviderId, string])[],
  profile: ModelProfile,
  build: (from: FreeProviderId, apiKey: string, id: string) => FallbackCandidate["model"],
): FallbackCandidate[] {
  return keys.flatMap(([from, apiKey]) => {
    const choice = modelFor(from, profile);
    const owner = createHash("sha256").update(apiKey).digest("hex").slice(0, 12);
    return [choice.nativeId, ...(choice.fallbackIds ?? [])].map((id) => ({
      key: `${from}:${id}:${owner}`,
      model: build(from, apiKey, id),
    }));
  });
}

function createProviderModel(provider: ProviderId, profile: ModelProfile, credential: string): ProviderModel {
  const factory = factories.get(provider);
  if (!factory) throw new Error(`Provider SDK for ${provider} was not loaded before create().`);
  const choice = modelFor(provider, profile);
  return factory(credential, choice.gatewayId, choice.nativeId, profile);
}

let localModel: Promise<ProviderModel> | undefined;

function loadLocalModel(config: LocalModelConfig): Promise<ProviderModel> {
  localModel ??= import("@ai-sdk/openai-compatible").then(({ createOpenAICompatible }) =>
    withPortableImages(
      createOpenAICompatible({
        name: "clara-local",
        baseURL: config.baseURL,
        apiKey: config.apiKey,
        includeUsage: true,
        fetch: patientFetch,
        transformRequestBody: (body) => (config.thinking ? body : { ...body, reasoning_effort: "none" }),
      })(config.modelId),
      { vision: config.vision },
    ),
  );
  return localModel;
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

interface SourceContext {
  session: { auth: { current: { principalType: string; principalId: string } | null } };
  turn: { id: string } | null;
  memo<T>(key: readonly (string | null)[], load: () => Promise<T>): Promise<T>;
}

/** Which credential this session's model calls run on, looked up once per turn. */
async function sourceForTurn(ctx: SourceContext): Promise<ModelSource> {
  const auth = ctx.session.auth.current;
  const userId = auth?.principalType === "user" ? auth.principalId : null;
  // The memo holds only which source to use, never key material.
  return ctx.memo(["clara.model-source", userId, ctx.turn?.id ?? null], () => modelSourceFor(userId));
}

/** The same decision outside a dynamic definition, for example to decide how many agents run at once. */
export async function modelSourceFor(userId: string | null): Promise<ModelSource> {
  const keys = userId ? await keyStore() : null;
  return selectModelSource({
    userId,
    provider: keys && userId ? await keys.activeProvider(userId) : null,
    prefersLocal: keys && userId ? await keys.prefersLocal(userId) : false,
    localAvailable: localModelFromEnv() !== null,
    fallbackAllowed: platformFallbackAllowed(),
  });
}

/** Whether the model behind this turn searches the web itself. Free and local models don't. */
export async function searchesNatively(ctx: SourceContext): Promise<boolean> {
  return hasNativeSearch(await sourceForTurn(ctx));
}

/**
 * The model for an agent at a given profile. Use as `model: claraModel("advanced")`.
 * Child sessions run with the sender's auth, so specialists pick up the same user key.
 */
export function claraModel(profile: ModelProfile) {
  return defineDynamic(async (ctx) => {
    const source = await sourceForTurn(ctx);
    switch (source.kind) {
      case "byok": {
        const choice = modelFor(source.provider, profile);
        return { model: byokModel(source.provider, profile), modelContextWindowTokens: choice.contextWindowTokens };
      }
      case "local": {
        const local = localModelFromEnv();
        if (!local) throw new Error("CLARA_LOCAL_MODEL_URL was removed while a turn was running.");
        return { model: await loadLocalModel(local), modelContextWindowTokens: local.contextWindowTokens };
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
