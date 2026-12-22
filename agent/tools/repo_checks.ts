import { defineTool } from "eve/tools";
import { z } from "zod";
import { RepoInput, repoDeps } from "../lib/repo-tools";
import { repositoryChecks } from "../lib/repo-workspace";

export default defineTool({
  description:
    "Read the CI check results on GitHub for a branch or commit (defaults to the workspace's current branch): success, failure with the failing checks, pending, or none.",
  inputSchema: z.object({
    repo: RepoInput,
    ref: z.string().max(200).optional().describe("Branch name or commit SHA."),
  }),
  async execute(input, ctx) {
    const deps = await repoDeps(ctx, input.repo);
    if (!deps.ok) return deps;
    return repositoryChecks(deps, input);
  },
});
