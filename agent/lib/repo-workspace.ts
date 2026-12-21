import {
  commitIdentity,
  GitHubError,
  isProtectedBranch,
  isValidBranchName,
  parseRepo,
  repoPath,
  type CheckSummary,
  type GitHubClient,
  type RepoRef,
} from "../../shared/github";

/**
 * The codebase workspace (milestone 5): clone a GitHub repository into the session sandbox,
 * work on a feature branch, push it and open a pull request. Branch protection is enforced
 * here, in code: nothing is ever pushed to the default branch or another protected branch,
 * and nothing is force-pushed.
 *
 * Commands run through `RepoShell`. `authenticated: true` asks the shell to add the user's
 * GitHub credential for that one command (see agent/lib/repo-shell.ts).
 */

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface RepoShell {
  run(command: string, options?: { authenticated?: boolean }): Promise<CommandResult>;
}

export type GitHubApi = Pick<GitHubClient, "getRepo" | "getUser" | "findOpenPull" | "createPull" | "checks">;

export type RepoResult<T> = ({ ok: true } & T) | { ok: false; error: string };

/** POSIX single-quote escaping for values that go into sandbox commands. */
export function shq(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

function describe(result: CommandResult): string {
  return (result.stderr || result.stdout).trim().slice(-2000);
}

export function resolveRepo(input: string): RepoRef | { error: string } {
  return parseRepo(input) ?? { error: `"${input}" is not a GitHub repository. Use owner/name or a github.com URL.` };
}

async function apiCall<T>(fn: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof GitHubError) {
      if (error.status === 404) return { error: "GitHub says this repository doesn't exist or your account can't see it." };
      if (error.status === 401) return { error: "GitHub rejected the saved sign-in. Reconnect GitHub in Settings." };
      return { error: error.message };
    }
    throw error;
  }
}

function isError(value: unknown): value is { error: string } {
  return Boolean(value && typeof value === "object" && "error" in value && Object.keys(value).length === 1);
}

export async function cloneRepository(
  deps: { shell: RepoShell; gh: GitHubApi },
  input: { repo: string; branch: string },
): Promise<RepoResult<{ path: string; repo: string; defaultBranch: string; branch: string; canPush: boolean; resumed: boolean }>> {
  const ref = resolveRepo(input.repo);
  if ("error" in ref) return fail(ref.error);
  if (!isValidBranchName(input.branch)) return fail(`"${input.branch}" isn't a valid branch name.`);

  const repo = await apiCall(() => deps.gh.getRepo(ref));
  if (isError(repo)) return fail(repo.error);
  if (isProtectedBranch(input.branch, repo.default_branch)) {
    return fail(`Work on a feature branch, not ${input.branch}. Clara never commits to ${repo.default_branch} or other protected branches.`);
  }

  const path = repoPath(ref);
  const p = shq(path);
  const exists = await deps.shell.run(`test -d ${p}/.git`);
  if (exists.exitCode !== 0) {
    const url = `https://github.com/${ref.owner}/${ref.repo}.git`;
    const clone = await deps.shell.run(`mkdir -p ${shq(`repos/${ref.owner}`)} && git clone --filter=blob:none ${shq(url)} ${p}`, {
      authenticated: true,
    });
    if (clone.exitCode !== 0) return fail(`git clone failed: ${describe(clone)}`);
  } else {
    const fetched = await deps.shell.run(`git -C ${p} fetch --prune origin`, { authenticated: true });
    if (fetched.exitCode !== 0) return fail(`git fetch failed: ${describe(fetched)}`);
  }

  const b = shq(input.branch);
  let resumed = false;
  const local = await deps.shell.run(`git -C ${p} rev-parse --verify --quiet ${shq(`refs/heads/${input.branch}`)}`);
  let checkout: CommandResult;
  if (local.exitCode === 0) {
    resumed = true;
    checkout = await deps.shell.run(`git -C ${p} checkout ${b}`);
  } else {
    const remote = await deps.shell.run(`git -C ${p} rev-parse --verify --quiet ${shq(`refs/remotes/origin/${input.branch}`)}`);
    resumed = remote.exitCode === 0;
    const start = resumed ? `origin/${input.branch}` : `origin/${repo.default_branch}`;
    checkout = await deps.shell.run(`git -C ${p} checkout -b ${b} ${shq(start)}`);
  }
  if (checkout.exitCode !== 0) return fail(`git checkout failed: ${describe(checkout)}`);

  // Commits are attributed to the person whose GitHub account Clara is using.
  const user = await apiCall(() => deps.gh.getUser());
  if (isError(user)) return fail(user.error);
  const who = commitIdentity(user);
  const identity = await deps.shell.run(`git -C ${p} config user.name ${shq(who.name)} && git -C ${p} config user.email ${shq(who.email)}`);
  if (identity.exitCode !== 0) return fail(`Setting the commit identity failed: ${describe(identity)}`);

  return {
    ok: true,
    path,
    repo: `${ref.owner}/${ref.repo}`,
    defaultBranch: repo.default_branch,
    branch: input.branch,
    canPush: repo.permissions?.push ?? false,
    resumed,
  };
}

async function currentBranch(shell: RepoShell, path: string): Promise<string | { error: string }> {
  const head = await shell.run(`git -C ${shq(path)} symbolic-ref --quiet --short HEAD`);
  if (head.exitCode !== 0) return { error: "The workspace isn't on a branch (detached HEAD). Check out your feature branch first." };
  return head.stdout.trim();
}

async function originMatches(shell: RepoShell, path: string, ref: RepoRef): Promise<boolean> {
  // Raw config values: both the fetch URL and any separate push URL must be this repository.
  const urls = await shell.run(`git -C ${shq(path)} config --get-all remote.origin.url; git -C ${shq(path)} config --get-all remote.origin.pushurl; true`);
  const values = urls.stdout.split("\n").map((v) => v.trim()).filter(Boolean);
  if (values.length === 0) return false;
  return values.every((value) => {
    const parsed = value.startsWith("https://github.com/") ? parseRepo(value) : null;
    return Boolean(parsed && parsed.owner.toLowerCase() === ref.owner.toLowerCase() && parsed.repo.toLowerCase() === ref.repo.toLowerCase());
  });
}

export async function pushBranch(
  deps: { shell: RepoShell; gh: GitHubApi },
  input: { repo: string },
): Promise<RepoResult<{ repo: string; branch: string; commit: string; compareUrl: string }>> {
  const ref = resolveRepo(input.repo);
  if ("error" in ref) return fail(ref.error);
  const path = repoPath(ref);
  const p = shq(path);
  if ((await deps.shell.run(`test -d ${p}/.git`)).exitCode !== 0) return fail(`Clone ${ref.owner}/${ref.repo} with repo_clone first.`);
  if (!(await originMatches(deps.shell, path, ref))) return fail("The workspace's origin remote no longer points at this repository. Clone it again.");

  const branch = await currentBranch(deps.shell, path);
  if (typeof branch !== "string") return fail(branch.error);
  const repo = await apiCall(() => deps.gh.getRepo(ref));
  if (isError(repo)) return fail(repo.error);
  if (!isValidBranchName(branch) || isProtectedBranch(branch, repo.default_branch)) {
    return fail(`Refusing to push ${branch}: it is protected. Create a feature branch and push that instead.`);
  }

  const status = await deps.shell.run(`git -C ${p} status --porcelain`);
  if (status.stdout.trim() !== "") return fail("There are uncommitted changes. Commit (or discard) them before pushing.");
  const ahead = await deps.shell.run(`git -C ${p} rev-list --count ${shq(`origin/${repo.default_branch}`)}..HEAD`);
  if (ahead.exitCode === 0 && ahead.stdout.trim() === "0") return fail(`${branch} has no commits beyond ${repo.default_branch}. Nothing to push.`);

  // No --force, ever: a rejected push means the remote branch moved.
  const push = await deps.shell.run(`git -C ${p} push origin ${shq(`HEAD:refs/heads/${branch}`)}`, { authenticated: true });
  if (push.exitCode !== 0) {
    const detail = describe(push);
    if (/non-fast-forward|fetch first|rejected/i.test(detail)) {
      return fail(`GitHub rejected the push because ${branch} changed remotely. Pull and rebase onto origin/${branch}, then push again. (${detail})`);
    }
    return fail(`git push failed: ${detail}`);
  }
  const sha = await deps.shell.run(`git -C ${p} rev-parse HEAD`);
  return {
    ok: true,
    repo: `${ref.owner}/${ref.repo}`,
    branch,
    commit: sha.stdout.trim(),
    compareUrl: `https://github.com/${ref.owner}/${ref.repo}/compare/${repo.default_branch}...${encodeURIComponent(branch)}`,
  };
}

export async function openPullRequest(
  deps: { shell: RepoShell; gh: GitHubApi },
  input: { repo: string; title: string; body: string; base?: string; draft?: boolean },
): Promise<RepoResult<{ url: string; number: number; head: string; base: string; existing: boolean }>> {
  const ref = resolveRepo(input.repo);
  if ("error" in ref) return fail(ref.error);
  const path = repoPath(ref);
  if ((await deps.shell.run(`test -d ${shq(path)}/.git`)).exitCode !== 0) return fail(`Clone ${ref.owner}/${ref.repo} with repo_clone first.`);
  const head = await currentBranch(deps.shell, path);
  if (typeof head !== "string") return fail(head.error);

  const repo = await apiCall(() => deps.gh.getRepo(ref));
  if (isError(repo)) return fail(repo.error);
  if (isProtectedBranch(head, repo.default_branch)) return fail(`Refusing to open a pull request from ${head}: it is protected.`);
  const base = input.base ?? repo.default_branch;
  if (!isValidBranchName(base)) return fail(`"${base}" isn't a valid base branch.`);
  if (base === head) return fail("The base and head branches are the same.");

  const existing = await apiCall(() => deps.gh.findOpenPull(ref, head));
  if (isError(existing)) return fail(existing.error);
  if (existing) return { ok: true, url: existing.html_url, number: existing.number, head, base, existing: true };

  const created = await apiCall(() =>
    deps.gh.createPull(ref, { title: input.title, body: input.body, head, base, draft: input.draft ?? false }),
  );
  if (isError(created)) {
    if (/No commits between/i.test(created.error)) return fail(`Push ${head} with repo_push before opening a pull request.`);
    return fail(created.error);
  }
  return { ok: true, url: created.html_url, number: created.number, head, base, existing: false };
}

export async function repositoryChecks(
  deps: { gh: GitHubApi; shell: RepoShell },
  input: { repo: string; ref?: string },
): Promise<RepoResult<{ repo: string; ref: string; checks: CheckSummary }>> {
  const ref = resolveRepo(input.repo);
  if ("error" in ref) return fail(ref.error);
  let gitRef = input.ref;
  if (!gitRef) {
    const branch = await currentBranch(deps.shell, repoPath(ref));
    if (typeof branch !== "string") return fail(branch.error);
    gitRef = branch;
  }
  if (!isValidBranchName(gitRef) && !/^[0-9a-f]{7,40}$/i.test(gitRef)) return fail(`"${gitRef}" isn't a branch or commit.`);
  const checks = await apiCall(() => deps.gh.checks(ref, gitRef));
  if (isError(checks)) return fail(checks.error);
  return { ok: true, repo: `${ref.owner}/${ref.repo}`, ref: gitRef, checks };
}
