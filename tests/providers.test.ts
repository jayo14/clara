import { describe, expect, it, vi } from "vitest";
import { MODEL_PROFILES } from "../shared/models";
import { checkKeyFormat, normalizeKey, PROVIDER_IDS, verifyKeyWithProvider } from "../shared/providers";

describe("key format", () => {
  it("accepts plausible keys and rejects others", () => {
    expect(checkKeyFormat("anthropic", "sk-ant-api03-abcdefghijklmnopqrstuvwxyz")).toBeNull();
    expect(checkKeyFormat("openai", "sk-proj-abcdefghijklmnopqrstuvwxyz")).toBeNull();
    expect(checkKeyFormat("gateway", "vck_abcdefghijklmnopqrstuvwxyz0123")).toBeNull();
    expect(checkKeyFormat("anthropic", "sk-proj-abcdefghijklmnopqrstuvwxyz")).toMatch(/Anthropic/);
    expect(checkKeyFormat("openai", "has space in it sk-")).toMatch(/spaces/);
  });

  it("strips whitespace and a Bearer prefix", () => {
    expect(normalizeKey("  Bearer sk-abc  ")).toBe("sk-abc");
  });
});

describe("verifyKeyWithProvider", () => {
  const ok = vi.fn(async () => new Response("{}", { status: 200 }));
  const denied = vi.fn(async () => new Response("no", { status: 401 }));
  const down = vi.fn(async () => {
    throw new Error("network");
  });

  it("calls the right endpoint with the right header", async () => {
    await verifyKeyWithProvider("anthropic", "sk-ant-x", ok as unknown as typeof fetch);
    const [url, init] = ok.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("api.anthropic.com");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("sk-ant-x");
  });

  it("maps 401 to invalid and network errors to unreachable", async () => {
    expect(await verifyKeyWithProvider("openai", "k", denied as unknown as typeof fetch)).toMatchObject({ ok: false, reason: "invalid" });
    expect(await verifyKeyWithProvider("gateway", "k", down as unknown as typeof fetch)).toMatchObject({ ok: false, reason: "unreachable" });
  });
});

describe("model profiles", () => {
  it("define advanced and standard for every provider", () => {
    for (const provider of PROVIDER_IDS) {
      expect(MODEL_PROFILES[provider].advanced.nativeId).toBeTruthy();
      expect(MODEL_PROFILES[provider].standard.contextWindowTokens).toBeGreaterThan(0);
    }
  });
});
