import type { ProviderId } from "./providers";

/**
 * Logical model profiles (ARCHITECTURE §7) mapped to a concrete model per provider.
 * Changing a model here never requires changing tools, skills or the app.
 *
 * gatewayId is what eve reports and looks up for context windows; nativeId is what a
 * direct provider SDK expects.
 */
export type ModelProfile = "advanced" | "standard";

export interface ModelChoice {
  gatewayId: string;
  nativeId: string;
  contextWindowTokens: number;
  /** Other models on the same key to try, in order, when this one is over its free limit. */
  fallbackIds?: readonly string[];
}

export const MODEL_PROFILES: Record<ProviderId, Record<ModelProfile, ModelChoice>> = {
  gateway: {
    advanced: { gatewayId: "anthropic/claude-opus-5.5", nativeId: "anthropic/claude-opus-5.5", contextWindowTokens: 200_000 },
    standard: { gatewayId: "anthropic/claude-sonnet-5", nativeId: "anthropic/claude-sonnet-5", contextWindowTokens: 200_000 },
  },
  anthropic: {
    advanced: { gatewayId: "anthropic/claude-opus-5.5", nativeId: "claude-opus-5-5", contextWindowTokens: 200_000 },
    standard: { gatewayId: "anthropic/claude-sonnet-5", nativeId: "claude-sonnet-5", contextWindowTokens: 200_000 },
  },
  openai: {
    advanced: { gatewayId: "openai/gpt-6-sol", nativeId: "gpt-6-sol", contextWindowTokens: 400_000 },
    standard: { gatewayId: "openai/gpt-6-luna", nativeId: "gpt-6-luna", contextWindowTokens: 400_000 },
  },
  // Free tiers. Gemini counts limits per model, so the two profiles start on different models and a
  // busy one falls through to the next. The window is kept well under Gemini's 1M so one long chat
  // doesn't spend the free tokens-per-minute allowance on every step.
  google: {
    advanced: {
      gatewayId: "google/gemini-3.8-flash",
      nativeId: "gemini-3.8-flash",
      contextWindowTokens: 200_000,
      fallbackIds: ["gemini-4-hydrogen", "gemini-3.6-flash", "gemini-helium", "gemini-3.5-flash-lite"],
    },
    standard: {
      gatewayId: "google/gemini-helium",
      nativeId: "gemini-helium",
      contextWindowTokens: 200_000,
      fallbackIds: ["gemini-3.5-flash-lite", "gemini-4-hydrogen", "gemini-3.6-flash", "gemini-3.1-flash-lite"],
    },
  },
  // openrouter/free picks a free model that supports what the request needs (tools, images).
  openrouter: {
    advanced: { gatewayId: "openrouter/free", nativeId: "openrouter/free", contextWindowTokens: 100_000 },
    standard: { gatewayId: "openrouter/free", nativeId: "openrouter/free", contextWindowTokens: 100_000 },
  },
};

export function modelFor(provider: ProviderId, profile: ModelProfile): ModelChoice {
  return MODEL_PROFILES[provider][profile];
}

/** A model on the person's own machine or network, through any OpenAI-compatible server (Ollama, LM Studio, llama.cpp). */
export interface LocalModelConfig {
  baseURL: string;
  modelId: string;
  apiKey: string | undefined;
  contextWindowTokens: number;
  /** False asks the server to skip hidden reasoning, which is slow without a GPU. */
  thinking: boolean;
  /** Whether it understands pictures, which using apps on a computer needs. */
  vision: boolean;
}

/**
 * Reads the local model from the environment. Only whoever runs this Clara can set it: the address
 * never comes from a person's settings, so nobody can point the server at an internal host.
 */
export function localModelFromEnv(env: Record<string, string | undefined> = process.env): LocalModelConfig | null {
  const url = env.CLARA_LOCAL_MODEL_URL?.trim();
  const modelId = env.CLARA_LOCAL_MODEL?.trim();
  if (!url || !modelId) return null;
  if (!/^https?:\/\//.test(url)) throw new Error("CLARA_LOCAL_MODEL_URL must start with http:// or https://.");
  const context = Number(env.CLARA_LOCAL_MODEL_CONTEXT ?? 32_000);
  return {
    baseURL: url.replace(/\/+$/, ""),
    modelId,
    apiKey: env.CLARA_LOCAL_MODEL_KEY?.trim() || undefined,
    contextWindowTokens: Number.isInteger(context) && context >= 8_000 ? context : 32_000,
    thinking: !/^(false|0|off)$/i.test(env.CLARA_LOCAL_MODEL_THINKING?.trim() ?? ""),
    vision: /^(true|1|on)$/i.test(env.CLARA_LOCAL_MODEL_VISION?.trim() ?? ""),
  };
}
