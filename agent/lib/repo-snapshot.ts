import type { ToolContext } from "eve/tools";
import { parseRepo } from "../../shared/github";
import { parseDiff, type RepoSnapshot } from "../../shared/repo-changes";
import { artifactOwner, rootSessionId } from "./artifacts";

/**
 * After a command that may have moved a branch, saves its diff for the web client's Code view, so
 * the person can read a change before approving the push. Never fails the command it follows.
 */

const MOVES_A_BRANCH = /\bgit\b[^|;&]*\b(commit|merge|rebase|reset|revert|cherry-pick|am|checkout|switch)\b/;

export const movesABranch = (command: string): boolean => MOVES_A_BRANCH.test(command);

/** owner/name for whatever form of the repository a tool was given. */
export function repoName(input: string): string {
  const ref = parseRepo(input);
  return ref ? `${ref.owner}/${ref.repo}` : input;
}

const MARK = "__clara__";

/** One line of facts, the commits, then the diff, for the repository whose HEAD moved last. */
export const SNAPSHOT = `
set -e
dir=$(ls -td repos/*/*/.git/logs/HEAD 2>/dev/null | head -1)
[ -n "$dir" ] || exit 3
repo=\${dir%/.git/logs/HEAD}
base=$(git -C "$repo" symbolic-ref --quiet --short refs/remotes/origin/HEAD)
branch=$(git -C "$repo" symbolic-ref --quiet --short HEAD)
printf '%s\\n%s\\n%s\\n%s\\n${MARK}\\n' "\${repo#repos/}" "$branch" "\${base#origin/}" "$(git -C "$repo" rev-parse HEAD)"
git -C "$repo" log --format='%H %s' -n 50 "$base..HEAD"
printf '${MARK}\\n'
git -C "$repo" -c core.quotepath=off diff --no-ext-diff --no-color -M "$base...HEAD" | head -c 1000000
`;

export function parseSnapshot(output: string): RepoSnapshot | null {
  const [facts, log, ...diff] = output.split(`${MARK}\n`);
  const [repo, branch, base, head] = (facts ?? "").split("\n");
  if (!repo || !branch || !base || !head || diff.length === 0) return null;
  const commits = (log ?? "")
    .split("\n")
    .filter(Boolean)
    .map((line) => ({ sha: line.slice(0, line.indexOf(" ")), message: line.slice(line.indexOf(" ") + 1, 240) }));
  return { repo, branch, base, head, commits, files: parseDiff(diff.join(`${MARK}\n`)) };
}

async function quietly(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    console.warn("clara: couldn't record a code change", error instanceof Error ? error.message : error);
  }
}

export async function recordRepoSnapshot(ctx: ToolContext): Promise<void> {
  const ownerId = artifactOwner(ctx);
  if (!ownerId || !process.env.DATABASE_URL) return;
  await quietly(async () => {
    const result = await (await ctx.getSandbox()).run({ command: SNAPSHOT });
    const snapshot = result.exitCode === 0 ? parseSnapshot(result.stdout) : null;
    if (!snapshot || snapshot.branch === snapshot.base) return;
    const [{ getDb }, { saveRepoChange }] = await Promise.all([import("../../shared/db/client"), import("../../shared/repo-changes")]);
    await saveRepoChange(await getDb(), ownerId, rootSessionId(ctx), snapshot);
  });
}

export async function recordRepoOutcome(ctx: ToolContext, repo: string, patch: { pushedHead?: string; pullUrl?: string }): Promise<void> {
  const ownerId = artifactOwner(ctx);
  if (!ownerId || !process.env.DATABASE_URL) return;
  await quietly(async () => {
    const [{ getDb }, { markRepoChange }] = await Promise.all([import("../../shared/db/client"), import("../../shared/repo-changes")]);
    await markRepoChange(await getDb(), ownerId, rootSessionId(ctx), repo, patch);
  });
}
