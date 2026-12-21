import { defineTool } from "eve/tools";
import { z } from "zod";
import { RepoInput, repoDeps } from "../lib/repo-tools";
import { recordRepoOutcome } from "../lib/repo-snapshot";
import { pushBranch } from "../lib/repo-workspace";

export default defineTool({
  description:
    "Push the current feature branch of a cloned repository to GitHub. Commit your changes with git first. Never pushes the default or another protected branch and never force-pushes. Needs the user's approval.",
  inputSchema: z.object({ repo: RepoInput }),
  async execute(input, ctx) {
    const deps = await repoDeps(ctx, input.repo);
    if (!deps.ok) return deps;
    const result = await pushBranch(deps, input);
    if (result.ok) await recordRepoOutcome(ctx, result.repo, { pushedHead: result.commit });
    return result;
  },
});
