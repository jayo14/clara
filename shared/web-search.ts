/**
 * Web search for models that don't bring their own: the person's own SearXNG, or Tavily, which
 * answers without a key up to a shared limit. Configured by whoever runs this Clara.
 */

export type SearchProvider = { kind: "searxng"; url: string } | { kind: "tavily"; apiKey: string | undefined };

export interface SearchHit {
  title: string;
  url: string;
  snippet: string;
  published?: string;
}

export function searchProviderFromEnv(env: Record<string, string | undefined> = process.env): SearchProvider | null {
  if (/^(off|false|0)$/i.test(env.CLARA_SEARCH?.trim() ?? "")) return null;
  const url = env.CLARA_SEARCH_URL?.trim();
  if (url) return { kind: "searxng", url: url.replace(/\/+$/, "") };
  return { kind: "tavily", apiKey: env.TAVILY_API_KEY?.trim() || undefined };
}

export class SearchError extends Error {}

export async function searchWeb(
  provider: SearchProvider,
  input: { query: string; maxResults: number; news?: boolean },
  fetchImpl: typeof fetch = fetch,
): Promise<SearchHit[]> {
  const signal = AbortSignal.timeout(20_000);
  const response = await (provider.kind === "searxng"
    ? fetchImpl(
        `${provider.url}/search?${new URLSearchParams({ q: input.query, format: "json", categories: input.news ? "news" : "general" })}`,
        { signal },
      )
    : fetchImpl("https://api.tavily.com/search", {
        method: "POST",
        signal,
        headers: {
          "content-type": "application/json",
          ...(provider.apiKey ? { authorization: `Bearer ${provider.apiKey}` } : { "x-tavily-access-mode": "keyless" }),
        },
        body: JSON.stringify({ query: input.query, max_results: input.maxResults, topic: input.news ? "news" : "general" }),
      })
  ).catch((error: unknown) => {
    throw new SearchError(`Search didn't answer: ${error instanceof Error ? error.message : String(error)}`);
  });

  if (!response.ok) throw new SearchError(explain(provider, response.status));
  const body = (await response.json().catch(() => null)) as { results?: unknown } | null;
  if (!Array.isArray(body?.results)) throw new SearchError("Search answered with something other than results.");
  return body.results.flatMap(toHit).slice(0, input.maxResults);
}

function toHit(raw: unknown): SearchHit[] {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (typeof r.url !== "string" || !/^https?:\/\//.test(r.url)) return [];
  const published = r.published_date ?? r.publishedDate;
  return [
    {
      title: typeof r.title === "string" ? r.title.slice(0, 300) : r.url,
      url: r.url,
      snippet: typeof r.content === "string" ? r.content.slice(0, 1_200) : "",
      ...(typeof published === "string" ? { published } : {}),
    },
  ];
}

function explain(provider: SearchProvider, status: number): string {
  if (provider.kind === "searxng") {
    return status === 403
      ? "The SearXNG server refused JSON results. Add `json` to `search.formats` in its settings.yml."
      : `The SearXNG server answered ${status}.`;
  }
  if (status === 401) return "Tavily rejected TAVILY_API_KEY.";
  if (status === 429 || status === 432 || status === 433) {
    return provider.apiKey
      ? "The Tavily plan's search limit is used up."
      : "Free search without a key is over its limit. A free Tavily key (TAVILY_API_KEY) or your own SearXNG (CLARA_SEARCH_URL) lifts it. web_fetch still opens pages by address.";
  }
  return `Tavily answered ${status}.`;
}
