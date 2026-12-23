import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { searchProviderFromEnv, searchWeb } from "../../shared/web-search";
import { searchesNatively } from "./models";

/** Web search for free and local models, which have none of their own. Absent when the model does. */
export default defineDynamic(async (ctx) => {
  const provider = searchProviderFromEnv();
  if (!provider || (await searchesNatively(ctx))) return null;
  return defineTool({
    description:
      "Search the web. Returns titles, addresses and short extracts. Open a result with web_fetch before relying on it, and cite the address.",
    inputSchema: z.object({
      query: z.string().min(2).max(400).describe("What to search for, in plain words."),
      maxResults: z.number().int().min(1).max(15).default(6),
      news: z.boolean().default(false).describe("True for recent news."),
    }),
    async execute(input) {
      return { results: await searchWeb(provider, input) };
    },
  });
});
