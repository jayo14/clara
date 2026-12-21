import { defineTool } from "eve/tools";
import { z } from "zod";
import { RepoInput, repoDeps } from "../lib/repo-tools";
import { cloneRepository } from "../lib/repo-workspace";

export default defineTool({
  description:
    "Clone a GitHub repository into the workspace (repos/<owner>/<name>) using the user's GitHub account, and check out a feature branch to work on. Calling it again for the same repository fetches and resumes the branch. The default branch and other protected branches can't be used as the work branch.",
  inputSchema: z.object({
    repo: RepoInput,
    branch: z
      .string()
      .min(1)
      .max(200)
      .describe('Feature branch to work on, such as "clara/fix-login-timeout". Created from the default branch if it doesn\'t exist.'),
  }),
  async execute(input, ctx) {
    const deps = await repoDeps(ctx, input.repo);
    if (!deps.ok) return deps;
    return cloneRepository(deps, input);
  },
});
