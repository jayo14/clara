import type { ToolContext } from "eve/tools";
import { z } from "zod";
import { githubForTurn } from "./github-access";
import { sandboxRepoShell } from "./repo-shell";
import type { GitHubApi, RepoShell } from "./repo-workspace";

/** Shared plumbing for the repo_* tools: the user's GitHub client and an authenticated sandbox shell. */
export async function repoDeps(ctx: ToolContext): Promise<{ ok: true; gh: GitHubApi; shell: RepoShell } | { ok: false; error: string }> {
  const github = await githubForTurn(ctx);
  if (!github.ok) return github;
  const sandbox = await ctx.getSandbox();
  return { ok: true, gh: github.client, shell: sandboxRepoShell(sandbox, github.token, ctx.session.id) };
}

export const RepoInput = z
  .string()
  .min(3)
  .max(200)
  .describe('The GitHub repository: "owner/name" or its github.com URL.');
