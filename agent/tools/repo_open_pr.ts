import { defineTool } from "eve/tools";
import { z } from "zod";
import { RepoInput, repoDeps } from "../lib/repo-tools";
import { recordRepoOutcome, repoName } from "../lib/repo-snapshot";
import { openPullRequest } from "../lib/repo-workspace";

export default defineTool({
  description:
    "Open a pull request from the current feature branch of a cloned repository (push it with repo_push first). Returns the existing pull request if one is already open for the branch. Needs the user's approval.",
  inputSchema: z.object({
    repo: RepoInput,
    title: z.string().min(3).max(200),
    body: z
      .string()
      .max(20_000)
      .describe("What changed and why, how it was tested (exact commands and results), and anything left to do."),
    base: z.string().max(200).optional().describe("Target branch. Defaults to the repository's default branch."),
    draft: z.boolean().optional().describe("Open as a draft. Use when tests fail or the work is incomplete."),
  }),
  async execute(input, ctx) {
    const deps = await repoDeps(ctx, input.repo);
    if (!deps.ok) return deps;
    const result = await openPullRequest(deps, input);
    if (result.ok) await recordRepoOutcome(ctx, repoName(input.repo), { pullUrl: result.url });
    return result;
  },
});
