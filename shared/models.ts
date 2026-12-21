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
};

export function modelFor(provider: ProviderId, profile: ModelProfile): ModelChoice {
  return MODEL_PROFILES[provider][profile];
}
