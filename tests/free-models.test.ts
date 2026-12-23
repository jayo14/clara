import { APICallError } from "ai";
import { describe, expect, it, vi } from "vitest";
import { fallbackModel, type FallbackCandidate, FreeLimitError } from "../agent/lib/fallback-model";
import { cooldownMs, pickCandidates } from "../shared/free-limits";
import { localModelFromEnv } from "../shared/models";
import { hasNativeSearch, selectModelSource, wideParallelism } from "../shared/model-routing";

const refusal = (statusCode: number, responseBody = "", responseHeaders: Record<string, string> = {}) =>
  new APICallError({ message: "no", url: "https://x", requestBodyValues: {}, statusCode, responseBody, responseHeaders });

function candidate(key: string, answer: () => Promise<unknown>): FallbackCandidate & { calls: ReturnType<typeof vi.fn> } {
  const calls = vi.fn(answer);
  return { key, calls, model: { specificationVersion: "v4", provider: "t", modelId: key, supportedUrls: {}, doGenerate: calls, doStream: calls } as never };
}
const options = { prompt: [] } as never;

describe("cooldownMs", () => {
  it("reads Gemini's retry delay, and waits longer for a daily limit", () => {
    expect(cooldownMs({ statusCode: 429, responseBody: '{"retryDelay": "37s"}' }, 0)).toBe(37_500);
    expect(cooldownMs({ statusCode: 429, responseBody: '"GenerateRequestsPerDayPerProjectPerModel-FreeTier" "retryDelay": "3s"' }, 0)).toBe(3_600_000);
  });
  it("reads OpenRouter's reset time and falls back to a minute", () => {
    expect(cooldownMs({ statusCode: 429, responseHeaders: { "x-ratelimit-reset": "11000" } }, 1_000)).toBe(10_500);
    expect(cooldownMs({ statusCode: 429 }, 0)).toBe(60_000);
  });
});

describe("pickCandidates", () => {
  it("skips resting models and says how long until the first is back", () => {
    const all = [{ key: "a" }, { key: "b" }];
    expect(pickCandidates(all, new Map([["a", 50]]), 10).ready).toEqual([{ key: "b" }]);
    expect(pickCandidates(all, new Map([["a", 50], ["b", 30]]), 10)).toEqual({ ready: [], waitMs: 20 });
  });
});

describe("fallbackModel", () => {
  it("moves on when a model is over its limit, and leaves it alone next time", async () => {
    const a = candidate("a", async () => Promise.reject(refusal(429)));
    const b = candidate("b", async () => "from b");
    const model = fallbackModel("free", [a, b], { now: () => 0, restingUntil: new Map() });
    expect(await model.doStream(options)).toBe("from b");
    expect(await model.doStream(options)).toBe("from b");
    expect(a.calls).toHaveBeenCalledTimes(1);
  });
  it("waits out a short limit", async () => {
    let at = 0;
    let first = true;
    const a = candidate("a", async () => (first ? ((first = false), Promise.reject(refusal(429, '"retryDelay":"5s"'))) : "ok"));
    const model = fallbackModel("free", [a], { now: () => at, sleep: async (ms) => void (at += ms), restingUntil: new Map() });
    expect(await model.doStream(options)).toBe("ok");
    expect(at).toBe(5_500);
  });
  it("explains itself when every model is out for the day", async () => {
    const a = candidate("a", async () => Promise.reject(refusal(429, "PerDay")));
    await expect(fallbackModel("free", [a], { now: () => 0, restingUntil: new Map() }).doStream(options)).rejects.toThrow(FreeLimitError);
  });
  it("doesn't hide a rejected key or a bad request behind another model", async () => {
    const a = candidate("a", async () => Promise.reject(refusal(401)));
    const b = candidate("b", async () => "from b");
    await expect(fallbackModel("free", [a, b], { restingUntil: new Map() }).doStream(options)).rejects.toMatchObject({ statusCode: 401 });
    expect(b.calls).not.toHaveBeenCalled();
  });
});

describe("local model", () => {
  const env = { CLARA_LOCAL_MODEL_URL: "http://localhost:11434/v1/", CLARA_LOCAL_MODEL: "qwen3" };
  it("needs an address and a name", () => {
    expect(localModelFromEnv({})).toBeNull();
    expect(localModelFromEnv(env)).toMatchObject({ baseURL: "http://localhost:11434/v1", modelId: "qwen3", contextWindowTokens: 32_000, thinking: true });
    expect(() => localModelFromEnv({ ...env, CLARA_LOCAL_MODEL_URL: "localhost" })).toThrow();
  });
  it("answers when there is no key, or when the person prefers it", () => {
    const base = { userId: "u", fallbackAllowed: true, localAvailable: true };
    expect(selectModelSource({ ...base, provider: null })).toEqual({ kind: "local" });
    expect(selectModelSource({ ...base, provider: "google" })).toEqual({ kind: "byok", provider: "google" });
    expect(selectModelSource({ ...base, provider: "google", prefersLocal: true })).toEqual({ kind: "local" });
    expect(selectModelSource({ ...base, localAvailable: false, provider: null, prefersLocal: true })).toEqual({ kind: "platform" });
  });
  it("knows which models search, and how wide each can go", () => {
    expect(hasNativeSearch({ kind: "byok", provider: "anthropic" })).toBe(true);
    expect(hasNativeSearch({ kind: "byok", provider: "google" })).toBe(false);
    expect(hasNativeSearch({ kind: "local" })).toBe(false);
    expect(wideParallelism({ kind: "local" })).toBeLessThan(wideParallelism({ kind: "byok", provider: "openrouter" }));
  });
});
