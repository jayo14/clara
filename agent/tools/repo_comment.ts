import { defineTool } from "eve/tools";
import { z } from "zod";
import { parseRepo } from "../../shared/github";
import { RepoInput, repoDeps } from "../lib/repo-tools";

export default defineTool({
  description:
    "Comment on a GitHub issue or pull request as the user. Needs their approval unless they turned that off for GitHub in Connections.",
  inputSchema: z.object({
    repo: RepoInput,
    number: z.number().int().positive().describe("The issue or pull request number."),
    body: z.string().min(1).max(20_000).describe("The comment, in GitHub Markdown."),
  }),
  async execute(input, ctx) {
    const ref = parseRepo(input.repo);
    if (!ref) return { ok: false as const, error: `"${input.repo}" isn't a GitHub repository.` };
    const deps = await repoDeps(ctx, input.repo);
    if (!deps.ok) return deps;
    const comment = await deps.gh.comment(ref, input.number, input.body);
    return { ok: true as const, url: comment.html_url };
  },
});
