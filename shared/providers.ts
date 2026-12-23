import { z } from "zod";

/** Providers a user can bring their own key for. */
export const PROVIDERS = {
  gateway: {
    label: "Vercel AI Gateway",
    hint: "One key for every model (Anthropic, OpenAI, Google and more). Recommended.",
    keyPattern: /^[A-Za-z0-9_\-.]{20,}$/,
    docsUrl: "https://vercel.com/docs/ai-gateway/authentication",
  },
  anthropic: {
    label: "Anthropic",
    hint: "Claude models directly from Anthropic.",
    keyPattern: /^sk-ant-[A-Za-z0-9_\-]{20,}$/,
    docsUrl: "https://console.anthropic.com/settings/keys",
  },
  openai: {
    label: "OpenAI",
    hint: "GPT models directly from OpenAI.",
    keyPattern: /^sk-[A-Za-z0-9_\-]{20,}$/,
    docsUrl: "https://platform.openai.com/api-keys",
  },
  google: {
    label: "Google Gemini",
    hint: "Free: Google's free tier covers Gemini Flash models. When one hits its limit, Clara moves to the next. Google may use free-tier prompts to improve its products.",
    keyPattern: /^[A-Za-z0-9_\-.]{20,}$/,
    docsUrl: "https://aistudio.google.com/apikey",
  },
  openrouter: {
    label: "OpenRouter",
    hint: "Free: Clara only uses OpenRouter's free models, never a paid one. 50 requests a day, so it works best as a backup for Gemini.",
    keyPattern: /^sk-or-[A-Za-z0-9_\-]{20,}$/,
    docsUrl: "https://openrouter.ai/settings/keys",
  },
} as const;

export type ProviderId = keyof typeof PROVIDERS;
export const PROVIDER_IDS = Object.keys(PROVIDERS) as [ProviderId, ...ProviderId[]];
export const ProviderIdSchema = z.enum(PROVIDER_IDS);

/** Order Clara picks a provider in when the user has several keys and no preference. */
export const PROVIDER_PRIORITY: readonly ProviderId[] = ["gateway", "anthropic", "openai", "google", "openrouter"];

/**
 * Providers whose free tier Clara runs on. A session on one of these may fall over to another one
 * the person also saved a key for. It never falls over to a provider that charges.
 */
export const FREE_PROVIDERS = ["google", "openrouter"] as const satisfies readonly ProviderId[];
export type FreeProviderId = (typeof FREE_PROVIDERS)[number];

export function isFreeProvider(provider: string): provider is FreeProviderId {
  return (FREE_PROVIDERS as readonly string[]).includes(provider);
}

export function normalizeKey(raw: string): string {
  return raw.trim().replace(/^Bearer\s+/i, "");
}

export function checkKeyFormat(provider: ProviderId, key: string): string | null {
  if (key.length > 512) return "That key is too long to be an API key.";
  if (/\s/.test(key)) return "API keys don't contain spaces.";
  if (!PROVIDERS[provider].keyPattern.test(key)) {
    return `That doesn't look like a ${PROVIDERS[provider].label} key.`;
  }
  return null;
}

export function last4(key: string): string {
  return key.slice(-4);
}

export type KeyCheck = { ok: true } | { ok: false; reason: "invalid" | "unreachable"; message: string };

/**
 * Confirms a key works with one cheap, read-only request. Never logs or returns the key.
 * `fetchImpl` is injectable for tests.
 */
export async function verifyKeyWithProvider(
  provider: ProviderId,
  key: string,
  fetchImpl: typeof fetch = fetch,
): Promise<KeyCheck> {
  const request = verifyRequest(provider, key);

  let response: Response;
  try {
    response = await fetchImpl(request.url, { headers: request.headers, signal: AbortSignal.timeout(10_000) });
  } catch {
    return { ok: false, reason: "unreachable", message: `Couldn't reach ${PROVIDERS[provider].label} to check the key. Try again.` };
  }
  if (response.ok) return { ok: true };
  // Google answers 400 API_KEY_INVALID for a wrong key.
  if (response.status === 401 || response.status === 403 || (provider === "google" && response.status === 400)) {
    return { ok: false, reason: "invalid", message: `${PROVIDERS[provider].label} rejected this key.` };
  }
  return {
    ok: false,
    reason: "unreachable",
    message: `${PROVIDERS[provider].label} answered ${response.status} while checking the key. Try again.`,
  };
}

function verifyRequest(provider: ProviderId, key: string): { url: string; headers: Record<string, string> } {
  const bearer = { authorization: `Bearer ${key}` };
  switch (provider) {
    case "anthropic":
      return { url: "https://api.anthropic.com/v1/models?limit=1", headers: { "x-api-key": key, "anthropic-version": "2023-06-01" } };
    case "openai":
      return { url: "https://api.openai.com/v1/models", headers: bearer };
    case "google":
      return { url: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", headers: { "x-goog-api-key": key } };
    case "openrouter":
      return { url: "https://openrouter.ai/api/v1/key", headers: bearer };
    case "gateway":
      return { url: "https://ai-gateway.vercel.sh/v1/credits", headers: bearer };
  }
}
