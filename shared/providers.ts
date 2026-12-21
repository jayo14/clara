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
} as const;

export type ProviderId = keyof typeof PROVIDERS;
export const PROVIDER_IDS = Object.keys(PROVIDERS) as [ProviderId, ...ProviderId[]];
export const ProviderIdSchema = z.enum(PROVIDER_IDS);

/** Order Clara picks a provider in when the user has several keys and no preference. */
export const PROVIDER_PRIORITY: readonly ProviderId[] = ["gateway", "anthropic", "openai"];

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
  const request: { url: string; headers: Record<string, string> } =
    provider === "anthropic"
      ? {
          url: "https://api.anthropic.com/v1/models?limit=1",
          headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
        }
      : provider === "openai"
        ? { url: "https://api.openai.com/v1/models", headers: { authorization: `Bearer ${key}` } }
        : { url: "https://ai-gateway.vercel.sh/v1/credits", headers: { authorization: `Bearer ${key}` } };

  let response: Response;
  try {
    response = await fetchImpl(request.url, { headers: request.headers, signal: AbortSignal.timeout(10_000) });
  } catch {
    return { ok: false, reason: "unreachable", message: `Couldn't reach ${PROVIDERS[provider].label} to check the key. Try again.` };
  }
  if (response.ok) return { ok: true };
  if (response.status === 401 || response.status === 403) {
    return { ok: false, reason: "invalid", message: `${PROVIDERS[provider].label} rejected this key.` };
  }
  return {
    ok: false,
    reason: "unreachable",
    message: `${PROVIDERS[provider].label} answered ${response.status} while checking the key. Try again.`,
  };
}
