import type { ToolContext } from "eve/tools";
import { type RepoRef, parseRepo } from "../../shared/github";
import { webUserId } from "./principal";

async function settingsFor(userId: string) {
  const [{ getDb }, settings] = await Promise.all([import("../../shared/db/client"), import("../../shared/connectors/settings")]);
  return { settings, current: (await settings.getGitHubSettings(await getDb(), userId)) ?? settings.DEFAULT_GITHUB_SETTINGS };
}

/** Why Clara may not touch this repository, or null. The person picks repositories in Connections. */
export async function repoRefusal(ctx: Pick<ToolContext, "session">, repo: string): Promise<string | null> {
  const userId = webUserId(ctx.session.auth.current);
  if (!userId || !process.env.DATABASE_URL) return null;
  const ref: RepoRef | null = parseRepo(repo);
  if (!ref) return null; // the tool reports a malformed name itself
  const { settings, current } = await settingsFor(userId);
  return settings.repoAllowed(current, ref)
    ? null
    : `The user hasn't given Clara access to ${ref.owner}/${ref.repo}. Ask them to add it under Connections → GitHub.`;
}

/** Whether a comment on an issue waits for the person. It does unless they switched that off. */
export async function asksBeforeComment(userId: string | undefined): Promise<boolean> {
  if (!userId || !process.env.DATABASE_URL) return true;
  try {
    return (await settingsFor(userId)).current.askBeforeComment;
  } catch {
    return true;
  }
}
