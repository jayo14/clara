import type { ToolContext } from "eve/tools";
import { z } from "zod";
import type { GitHubClient } from "../../shared/github";
import { githubForTurn } from "./github-access";
import { repoRefusal } from "./github-settings";
import { sandboxRepoShell } from "./repo-shell";
import type { RepoShell } from "./repo-workspace";

/** Shared plumbing for the repo_* tools: the user's GitHub client and an authenticated sandbox shell. */
export async function repoDeps(ctx: ToolContext, repo: string): Promise<{ ok: true; gh: GitHubClient; shell: RepoShell } | { ok: false; error: string }> {
  const refusal = await repoRefusal(ctx, repo);
  if (refusal) return { ok: false, error: refusal };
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
