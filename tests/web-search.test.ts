import { describe, expect, it, vi } from "vitest";
import { searchProviderFromEnv, searchWeb } from "../shared/web-search";

const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("web search", () => {
  it("picks SearXNG when set, Tavily otherwise, or nothing when turned off", () => {
    expect(searchProviderFromEnv({ CLARA_SEARCH_URL: "http://localhost:8888/" })).toEqual({ kind: "searxng", url: "http://localhost:8888" });
    expect(searchProviderFromEnv({})).toEqual({ kind: "tavily", apiKey: undefined });
    expect(searchProviderFromEnv({ CLARA_SEARCH: "off" })).toBeNull();
  });
  it("returns only web addresses, trimmed to the limit", async () => {
    const fetchImpl = reply({ results: [{ url: "javascript:alert(1)", title: "x" }, { url: "https://a.test", title: "A", content: "a" }, { url: "https://b.test" }] });
    expect(await searchWeb({ kind: "searxng", url: "http://s" }, { query: "q", maxResults: 1 }, fetchImpl)).toEqual([{ title: "A", url: "https://a.test", snippet: "a" }]);
  });
  it("asks Tavily without a key only when there is none", async () => {
    const fetchImpl = reply({ results: [] });
    await searchWeb({ kind: "tavily", apiKey: undefined }, { query: "q", maxResults: 1 }, fetchImpl);
    await searchWeb({ kind: "tavily", apiKey: "k" }, { query: "q", maxResults: 1 }, fetchImpl);
    const headers = vi.mocked(fetchImpl).mock.calls.map((c) => c[1]?.headers);
    expect(headers[0]).toHaveProperty("x-tavily-access-mode", "keyless");
    expect(headers[1]).toEqual({ "content-type": "application/json", authorization: "Bearer k" });
  });
  it("says what to do about a limit", async () => {
    await expect(searchWeb({ kind: "tavily", apiKey: undefined }, { query: "q", maxResults: 1 }, reply({}, 429))).rejects.toThrow(/TAVILY_API_KEY/);
  });
});
