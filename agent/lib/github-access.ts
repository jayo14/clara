import type { ToolContext } from "eve/tools";
import { GitHubClient } from "../../shared/github";
import { WEB_AUTHENTICATOR } from "./web-auth";

export type GitHubSession = { ok: true; token: string; client: GitHubClient } | { ok: false; error: string };

/**
 * The GitHub credential for the person behind this turn: their own linked GitHub account
 * (Settings → GitHub). In local development only, callers without a web sign-in (eve dev,
 * the REPL) may use GITHUB_TOKEN instead.
 */
export async function githubForTurn(ctx: Pick<ToolContext, "session">): Promise<GitHubSession> {
  const auth = ctx.session.auth.current;
  if (auth?.principalType === "user" && auth.authenticator === WEB_AUTHENTICATOR) {
    const [{ githubAccessFor }, { agentAuth }, { getDb }] = await Promise.all([
      import("../../shared/github-auth"),
      import("./web-auth"),
      import("../../shared/db/client"),
    ]);
    const access = await githubAccessFor(await agentAuth(), await getDb(), auth.principalId);
    if (!access) {
      return { ok: false, error: "GitHub isn't connected. Ask the user to connect GitHub in Settings → GitHub, then try again." };
    }
    if (!access.canWrite) {
      return {
        ok: false,
        error: "The user's GitHub connection doesn't include repository access. Ask them to reconnect GitHub in Settings → GitHub.",
      };
    }
    return { ok: true, token: access.token, client: new GitHubClient(access.token) };
  }

  const local = !process.env.VERCEL_ENV && !process.env.VERCEL;
  if (local && process.env.GITHUB_TOKEN) {
    return { ok: true, token: process.env.GITHUB_TOKEN, client: new GitHubClient(process.env.GITHUB_TOKEN) };
  }
  return { ok: false, error: "Repository work needs a signed-in user with GitHub connected (Settings → GitHub)." };
}
