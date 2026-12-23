import { isFreeProvider, type ProviderId } from "./providers";

/**
 * Pure routing rules for which credential a model call runs on (ADR 0005).
 * The eve wiring lives in agent/lib/models.ts; keep this file free of I/O.
 */

export type ModelSource =
  | { kind: "byok"; provider: ProviderId }
  | { kind: "local" }
  | { kind: "platform" }
  | { kind: "missing" };

/**
 * The platform's own AI Gateway credential is a fallback for development and for
 * deployments that opt in. An explicit CLARA_PLATFORM_KEY_FALLBACK wins; otherwise it is
 * on everywhere except a Vercel production deployment.
 */
export function platformFallbackAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  const flag = env.CLARA_PLATFORM_KEY_FALLBACK?.trim().toLowerCase();
  if (flag === "true" || flag === "1") return true;
  if (flag === "false" || flag === "0") return false;
  return env.VERCEL_ENV !== "production";
}

export function selectModelSource(input: {
  /** The signed-in user, or null for app, service and anonymous sessions. */
  userId: string | null;
  /** The user's active BYOK provider, or null when they have saved no key. */
  provider: ProviderId | null;
  fallbackAllowed: boolean;
  /** This Clara has a local model configured (CLARA_LOCAL_MODEL_URL). */
  localAvailable?: boolean;
  /** The person asked for the local model even though they saved a key. */
  prefersLocal?: boolean;
}): ModelSource {
  if (input.localAvailable && input.prefersLocal) return { kind: "local" };
  if (input.userId !== null && input.provider !== null) return { kind: "byok", provider: input.provider };
  if (input.localAvailable) return { kind: "local" };
  return input.fallbackAllowed ? { kind: "platform" } : { kind: "missing" };
}

/** Models that come with their own web search. The others use Clara's (shared/web-search.ts). */
export function hasNativeSearch(source: ModelSource): boolean {
  return source.kind === "platform" || (source.kind === "byok" && !isFreeProvider(source.provider));
}

/**
 * How many agents a wide run keeps going at once. Free tiers count requests per minute, and one
 * machine answers one prompt at a time, so more agents there would only wait on each other.
 */
export function wideParallelism(source: ModelSource): number {
  if (source.kind === "local") return 2;
  if (source.kind === "byok" && isFreeProvider(source.provider)) return 4;
  return 10;
}

/**
 * A short-lived in-process cache for decrypted keys, so a warm instance doesn't hit the
 * database and decrypt on every model call. Entries never leave process memory.
 */
export class TokenCache {
  private readonly entries = new Map<string, { token: string; expiresAt: number }>();

  constructor(
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  get(key: string): string | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return null;
    }
    return entry.token;
  }

  set(key: string, token: string): number {
    const expiresAt = this.now() + this.ttlMs;
    this.entries.set(key, { token, expiresAt });
    return expiresAt;
  }

  delete(key: string): void {
    this.entries.delete(key);
  }
}

export function tokenCacheKey(userId: string, provider: ProviderId): string {
  return JSON.stringify([userId, provider]);
}
