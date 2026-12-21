import { describe, expect, it } from "vitest";
import { platformFallbackAllowed, selectModelSource, TokenCache, tokenCacheKey } from "../shared/model-routing";

describe("platformFallbackAllowed", () => {
  it("is on outside production by default", () => {
    expect(platformFallbackAllowed({})).toBe(true);
    expect(platformFallbackAllowed({ VERCEL_ENV: "preview" })).toBe(true);
  });
  it("is off in production by default", () => {
    expect(platformFallbackAllowed({ VERCEL_ENV: "production" })).toBe(false);
  });
  it("lets an explicit flag win", () => {
    expect(platformFallbackAllowed({ VERCEL_ENV: "production", CLARA_PLATFORM_KEY_FALLBACK: "true" })).toBe(true);
    expect(platformFallbackAllowed({ CLARA_PLATFORM_KEY_FALLBACK: "0" })).toBe(false);
  });
});

describe("selectModelSource", () => {
  it("uses the user's key when they saved one", () => {
    expect(selectModelSource({ userId: "u1", provider: "anthropic", fallbackAllowed: true })).toEqual({
      kind: "byok",
      provider: "anthropic",
    });
  });
  it("falls back to the platform key only when allowed", () => {
    expect(selectModelSource({ userId: "u1", provider: null, fallbackAllowed: true })).toEqual({ kind: "platform" });
    expect(selectModelSource({ userId: "u1", provider: null, fallbackAllowed: false })).toEqual({ kind: "missing" });
  });
  it("never uses a key without a signed-in user", () => {
    expect(selectModelSource({ userId: null, provider: "openai", fallbackAllowed: false })).toEqual({ kind: "missing" });
  });
});

describe("TokenCache", () => {
  it("expires entries after the TTL", () => {
    let now = 1_000;
    const cache = new TokenCache(100, () => now);
    const key = tokenCacheKey("u1", "openai");
    expect(cache.set(key, "sk-x")).toBe(1_100);
    expect(cache.get(key)).toBe("sk-x");
    now = 1_100;
    expect(cache.get(key)).toBeNull();
  });
  it("keys per user and provider", () => {
    const cache = new TokenCache(1_000);
    cache.set(tokenCacheKey("u1", "openai"), "a");
    expect(cache.get(tokenCacheKey("u2", "openai"))).toBeNull();
    expect(cache.get(tokenCacheKey("u1", "anthropic"))).toBeNull();
    cache.delete(tokenCacheKey("u1", "openai"));
    expect(cache.get(tokenCacheKey("u1", "openai"))).toBeNull();
  });
});
