import { z } from "zod";

/**
 * GitHub access for the codebase workspace (milestone 5). Pure helpers plus a small REST
 * client with an injectable fetch. The token is the signed-in user's own GitHub OAuth token;
 * it is never returned to callers, logged, or written into the sandbox's filesystem.
 */

const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,99})$/;

export interface RepoRef {
  owner: string;
  repo: string;
}

/** Accepts "owner/repo", "https://github.com/owner/repo(.git)" or "git@github.com:owner/repo.git". */
export function parseRepo(input: string): RepoRef | null {
  const trimmed = input.trim();
  const match =
    /^(?:https?:\/\/(?:www\.)?github\.com\/|git@github\.com:)?([^/\s:]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(trimmed);
  if (!match) return null;
  const [, owner, repo] = match;
  if (!owner || !repo || !NAME.test(owner) || !NAME.test(repo) || repo === "." || repo === "..") return null;
  return { owner, repo };
}

/** A conservative subset of git's ref-name rules, enough to keep names shell- and ref-safe. */
export function isValidBranchName(name: string): boolean {
  if (name.length === 0 || name.length > 200) return false;
  if (!/^[A-Za-z0-9._/-]+$/.test(name)) return false;
  if (name.startsWith("-") || name.startsWith("/") || name.endsWith("/") || name.endsWith(".") || name.endsWith(".lock")) {
    return false;
  }
  return !name.includes("..") && !name.includes("//") && !name.includes("/.") && name !== "HEAD";
}

const ALWAYS_PROTECTED = new Set(["main", "master", "production", "prod", "release", "trunk", "develop"]);

/** Branches Clara never pushes to: the repository's default branch and common long-lived names. */
export function isProtectedBranch(branch: string, defaultBranch: string): boolean {
  return branch === defaultBranch || ALWAYS_PROTECTED.has(branch) || branch.startsWith("release/");
}

/** Where a repository lives in the sandbox workspace. */
export function repoPath(ref: RepoRef): string {
  return `repos/${ref.owner}/${ref.repo}`;
}

/**
 * Per-command git config that authenticates github.com over HTTPS. Passed as process
 * environment for one `git` invocation, so the token is never written to .git/config,
 * the remote URL, or shell history.
 */
export function gitAuthEnv(token: string): Record<string, string> {
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  return {
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
  };
}

/** Removes any trace of the token from text that goes back to the model. */
export function redact(text: string, token: string): string {
  if (!token) return text;
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  return text.split(token).join("[redacted]").split(basic).join("[redacted]");
}

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "GitHubError";
  }
}

const RepoSchema = z.object({
  full_name: z.string(),
  default_branch: z.string(),
  private: z.boolean(),
  clone_url: z.string(),
  html_url: z.string(),
  archived: z.boolean().optional(),
  permissions: z.object({ push: z.boolean().optional(), pull: z.boolean().optional() }).partial().optional(),
});
export type GitHubRepo = z.infer<typeof RepoSchema>;

const UserSchema = z.object({ login: z.string(), id: z.number(), name: z.string().nullable().optional() });
export type GitHubUser = z.infer<typeof UserSchema>;

const PullSchema = z.object({ number: z.number(), html_url: z.string(), state: z.string(), draft: z.boolean().optional() });
export type GitHubPull = z.infer<typeof PullSchema>;

const RepoSummarySchema = z.object({ full_name: z.string(), private: z.boolean(), pushed_at: z.string().nullable() });
export type RepoSummary = z.infer<typeof RepoSummarySchema>;

const ComparisonSchema = z.object({
  files: z.array(z.object({ filename: z.string(), status: z.string(), additions: z.number(), deletions: z.number(), patch: z.string().optional() })).default([]),
});
export type Comparison = z.infer<typeof ComparisonSchema>;

const CheckRunsSchema = z.object({
  total_count: z.number(),
  check_runs: z.array(
    z.object({ name: z.string(), status: z.string(), conclusion: z.string().nullable(), html_url: z.string().nullable().optional() }),
  ),
});

export interface CheckSummary {
  state: "pending" | "success" | "failure" | "none";
  total: number;
  failing: string[];
  pending: string[];
}

export function summarizeChecks(runs: z.infer<typeof CheckRunsSchema>["check_runs"]): CheckSummary {
  if (runs.length === 0) return { state: "none", total: 0, failing: [], pending: [] };
  const pending = runs.filter((r) => r.status !== "completed").map((r) => r.name);
  const failing = runs
    .filter((r) => r.status === "completed" && !["success", "neutral", "skipped"].includes(r.conclusion ?? ""))
    .map((r) => `${r.name} (${r.conclusion ?? "unknown"})`);
  const state = failing.length > 0 ? "failure" : pending.length > 0 ? "pending" : "success";
  return { state, total: runs.length, failing, pending };
}

export class GitHubClient {
  constructor(
    private readonly token: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async request<T>(path: string, schema: z.ZodType<T>, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const response = await this.fetchImpl(`https://api.github.com${path}`, {
      method: init.method ?? "GET",
      headers: {
        authorization: `Bearer ${this.token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "clara-agent",
        ...(init.body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    if (!response.ok) {
      let detail = "";
      try {
        const json = (await response.json()) as { message?: string; errors?: Array<{ message?: string }> };
        detail = [json.message, ...(json.errors ?? []).map((e) => e.message)].filter(Boolean).join("; ");
      } catch {
        // Not JSON; keep the status only.
      }
      throw new GitHubError(`GitHub ${init.method ?? "GET"} ${path} failed with ${response.status}${detail ? `: ${detail}` : ""}`, response.status);
    }
    return schema.parse(await response.json());
  }

  getRepo(ref: RepoRef): Promise<GitHubRepo> {
    return this.request(`/repos/${ref.owner}/${ref.repo}`, RepoSchema);
  }

  getUser(): Promise<GitHubUser> {
    return this.request("/user", UserSchema);
  }

  async findOpenPull(ref: RepoRef, head: string): Promise<GitHubPull | null> {
    const pulls = await this.request(
      `/repos/${ref.owner}/${ref.repo}/pulls?state=open&head=${encodeURIComponent(`${ref.owner}:${head}`)}`,
      z.array(PullSchema),
    );
    return pulls[0] ?? null;
  }

  createPull(ref: RepoRef, input: { title: string; body: string; head: string; base: string; draft: boolean }): Promise<GitHubPull> {
    return this.request(`/repos/${ref.owner}/${ref.repo}/pulls`, PullSchema, { method: "POST", body: input });
  }

  /** Comments on an issue or pull request (GitHub treats both as issues here). */
  comment(ref: RepoRef, number: number, body: string): Promise<{ html_url: string }> {
    return this.request(`/repos/${ref.owner}/${ref.repo}/issues/${number}/comments`, z.object({ html_url: z.string() }), { method: "POST", body: { body } });
  }

  /** The repositories this account can reach, most recently pushed first. */
  async listRepos(limit = 100): Promise<RepoSummary[]> {
    return this.request(`/user/repos?sort=pushed&per_page=${limit}`, z.array(RepoSummarySchema));
  }

  /** The files a pull request or branch changes, with their patches. */
  async compare(ref: RepoRef, base: string, head: string): Promise<Comparison> {
    return this.request(`/repos/${ref.owner}/${ref.repo}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`, ComparisonSchema);
  }

  async checks(ref: RepoRef, gitRef: string): Promise<CheckSummary> {
    const result = await this.request(
      `/repos/${ref.owner}/${ref.repo}/commits/${encodeURIComponent(gitRef)}/check-runs?per_page=100`,
      CheckRunsSchema,
    );
    return summarizeChecks(result.check_runs);
  }
}

/** The noreply address GitHub attributes commits to for this account. */
export function commitIdentity(user: GitHubUser): { name: string; email: string } {
  return { name: user.name?.trim() || user.login, email: `${user.id}+${user.login}@users.noreply.github.com` };
}
