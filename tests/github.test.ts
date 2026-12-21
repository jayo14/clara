import { describe, expect, it } from "vitest";
import {
  commitIdentity,
  gitAuthEnv,
  GitHubClient,
  GitHubError,
  isProtectedBranch,
  isValidBranchName,
  parseRepo,
  redact,
  summarizeChecks,
} from "../shared/github";

describe("parseRepo", () => {
  it.each([
    ["jayo14/clara", { owner: "jayo14", repo: "clara" }],
    ["https://github.com/jayo14/clara", { owner: "jayo14", repo: "clara" }],
    ["https://github.com/jayo14/clara.git", { owner: "jayo14", repo: "clara" }],
    ["git@github.com:jayo14/clara.git", { owner: "jayo14", repo: "clara" }],
  ])("parses %s", (input, expected) => {
    expect(parseRepo(input)).toEqual(expected);
  });

  it.each(["clara", "https://gitlab.com/a/b", "a/b/c", "a/..", "a/b;rm -rf", "-x/y", ""])("rejects %s", (input) => {
    expect(parseRepo(input)).toBeNull();
  });
});

describe("branches", () => {
  it("accepts ordinary branch names and rejects unsafe ones", () => {
    expect(isValidBranchName("clara/fix-login-bug")).toBe(true);
    for (const bad of ["", "-f", "a..b", "a b", "a;b", "a/", "x.lock", "HEAD", "$(id)", "a//b"]) {
      expect(isValidBranchName(bad)).toBe(false);
    }
  });

  it("protects the default branch and long-lived branches", () => {
    expect(isProtectedBranch("trunk-x", "trunk-x")).toBe(true);
    expect(isProtectedBranch("main", "dev")).toBe(true);
    expect(isProtectedBranch("release/1.2", "main")).toBe(true);
    expect(isProtectedBranch("clara/fix", "main")).toBe(false);
  });
});

describe("credentials", () => {
  it("authenticates git per command and redacts every form of the token", () => {
    const token = "gho_secretTOKEN123";
    const env = gitAuthEnv(token);
    expect(env.GIT_CONFIG_KEY_0).toBe("http.https://github.com/.extraheader");
    const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
    expect(env.GIT_CONFIG_VALUE_0).toContain(basic);
    expect(redact(`fatal: ${token} and ${basic}`, token)).toBe("fatal: [redacted] and [redacted]");
  });

  it("uses the GitHub noreply address for commits", () => {
    expect(commitIdentity({ login: "ada", id: 42, name: null })).toEqual({ name: "ada", email: "42+ada@users.noreply.github.com" });
  });
});

describe("summarizeChecks", () => {
  it("reports failures before pending runs", () => {
    expect(summarizeChecks([])).toMatchObject({ state: "none" });
    expect(
      summarizeChecks([
        { name: "test", status: "completed", conclusion: "failure" },
        { name: "lint", status: "in_progress", conclusion: null },
      ]),
    ).toMatchObject({ state: "failure", failing: ["test (failure)"], pending: ["lint"] });
    expect(summarizeChecks([{ name: "lint", status: "completed", conclusion: "skipped" }]).state).toBe("success");
  });
});

describe("GitHubClient", () => {
  it("sends the token only in the Authorization header and surfaces API errors", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith("/repos/a/b")) {
        return new Response(
          JSON.stringify({ full_name: "a/b", default_branch: "main", private: true, clone_url: "https://github.com/a/b.git", html_url: "x", permissions: { push: true } }),
        );
      }
      return new Response(JSON.stringify({ message: "Validation Failed", errors: [{ message: "A pull request already exists" }] }), { status: 422 });
    }) as unknown as typeof fetch;
    const client = new GitHubClient("tok", fake);
    expect((await client.getRepo({ owner: "a", repo: "b" })).default_branch).toBe("main");
    expect((calls[0]?.init.headers as Record<string, string>).authorization).toBe("Bearer tok");
    expect(calls[0]?.url).not.toContain("tok");
    const failure = client.createPull({ owner: "a", repo: "b" }, { title: "t", body: "", head: "x", base: "main", draft: false });
    await expect(failure).rejects.toBeInstanceOf(GitHubError);
    await expect(failure).rejects.toThrow(/A pull request already exists/);
  });
});
