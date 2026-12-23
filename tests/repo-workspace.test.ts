import { execSync, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { cloneRepository, openPullRequest, pushBranch, repositoryChecks, shq, type GitHubApi, type RepoShell } from "../agent/lib/repo-workspace";
import { HAS_SANDBOX_SHELL } from "./helpers/sandbox";

/**
 * Real git against a local bare repository standing in for github.com: `insteadOf` rewrites
 * https://github.com/ URLs to the local directory, so remotes look exactly as in production.
 */
function setup() {
  const root = mkdtempSync(join(tmpdir(), "clara-repo-"));
  const remotes = join(root, "remotes");
  const workspace = join(root, "workspace");
  execSync(`mkdir -p ${remotes}/acme ${workspace} && git init -q --bare -b main ${remotes}/acme/widgets.git`);
  const seed = join(root, "seed");
  execSync(
    `git init -q -b main ${seed} && cd ${seed} && git config user.email s@x && git config user.name s && echo hi > README.md && git add . && git commit -qm init && git push -q ${remotes}/acme/widgets.git main`,
  );
  const commands: Array<{ command: string; authenticated: boolean }> = [];
  const shell: RepoShell = {
    async run(command, options) {
      commands.push({ command, authenticated: options?.authenticated ?? false });
      const result = spawnSync("bash", ["-c", command], {
        cwd: workspace,
        encoding: "utf8",
        env: {
          ...process.env,
          GIT_CONFIG_COUNT: "1",
          GIT_CONFIG_KEY_0: `url.${remotes}/.insteadOf`,
          GIT_CONFIG_VALUE_0: "https://github.com/",
        },
      });
      return { exitCode: result.status ?? 1, stdout: result.stdout, stderr: result.stderr };
    },
  };
  const pulls: unknown[] = [];
  const gh: GitHubApi = {
    getRepo: async () => ({
      full_name: "acme/widgets",
      default_branch: "main",
      private: true,
      clone_url: "https://github.com/acme/widgets.git",
      html_url: "https://github.com/acme/widgets",
      permissions: { push: true },
    }),
    getUser: async () => ({ login: "ada", id: 7, name: "Ada L" }),
    findOpenPull: async () => null,
    createPull: async (_ref, input) => {
      pulls.push(input);
      return { number: 12, html_url: "https://github.com/acme/widgets/pull/12", state: "open" };
    },
    checks: async () => ({ state: "pending", total: 1, failing: [], pending: ["test"] }),
  };
  const sh = (cmd: string) => execSync(cmd, { cwd: join(workspace, "repos/acme/widgets"), encoding: "utf8" }).trim();
  const remoteBranches = () => execSync(`git -C ${remotes}/acme/widgets.git branch --format='%(refname:short)'`, { encoding: "utf8" }).trim().split("\n");
  return { shell, gh, commands, pulls, sh, remoteBranches, remoteDir: `${remotes}/acme/widgets.git` };
}

let env: ReturnType<typeof setup>;
beforeEach(() => {
  env = setup();
});

describe.runIf(HAS_SANDBOX_SHELL)("repository workspace", () => {
  it("clones onto a feature branch with the user's commit identity", async () => {
    const result = await cloneRepository(env, { repo: "https://github.com/acme/widgets", branch: "clara/fix-typo" });
    expect(result).toMatchObject({ ok: true, path: "repos/acme/widgets", defaultBranch: "main", branch: "clara/fix-typo", resumed: false });
    expect(env.sh("git branch --show-current")).toBe("clara/fix-typo");
    expect(env.sh("git config user.email")).toBe("7+ada@users.noreply.github.com");
    expect(env.sh("git remote get-url origin")).toBe("https://github.com/acme/widgets.git");
    // Only network commands get credentials.
    expect(env.commands.filter((c) => c.authenticated).map((c) => c.command.split(" ")[0])).toEqual(["mkdir"]);
  });

  it("refuses protected work branches and bad input", async () => {
    expect(await cloneRepository(env, { repo: "acme/widgets", branch: "main" })).toMatchObject({ ok: false });
    expect(await cloneRepository(env, { repo: "acme/widgets", branch: "release/2" })).toMatchObject({ ok: false });
    expect(await cloneRepository(env, { repo: "acme/widgets", branch: "x;rm -rf ~" })).toMatchObject({ ok: false });
    expect(await cloneRepository(env, { repo: "not a repo", branch: "clara/x" })).toMatchObject({ ok: false });
  });

  it("pushes the feature branch, opens a PR, and never touches main", async () => {
    await cloneRepository(env, { repo: "acme/widgets", branch: "clara/fix-typo" });
    expect(await pushBranch(env, { repo: "acme/widgets" })).toMatchObject({ ok: false, error: expect.stringMatching(/no commits/) });
    env.sh("echo fixed > README.md && git commit -qam 'fix: typo'");
    const pushed = await pushBranch(env, { repo: "acme/widgets" });
    expect(pushed).toMatchObject({ ok: true, branch: "clara/fix-typo" });
    expect(env.remoteBranches().sort()).toEqual(["clara/fix-typo", "main"]);

    const pr = await openPullRequest(env, { repo: "acme/widgets", title: "Fix typo", body: "Fixes the README." });
    expect(pr).toMatchObject({ ok: true, number: 12, head: "clara/fix-typo", base: "main", existing: false });
    expect(env.pulls).toEqual([{ title: "Fix typo", body: "Fixes the README.", head: "clara/fix-typo", base: "main", draft: false }]);
    expect(await repositoryChecks(env, { repo: "acme/widgets" })).toMatchObject({ ok: true, ref: "clara/fix-typo" });
  });

  it("refuses to push from main even if the agent switched branches in the shell", async () => {
    await cloneRepository(env, { repo: "acme/widgets", branch: "clara/x" });
    env.sh("git checkout -q main && echo bad > README.md && git commit -qam 'direct to main'");
    expect(await pushBranch(env, { repo: "acme/widgets" })).toMatchObject({ ok: false, error: expect.stringMatching(/protected/) });
    expect(await openPullRequest(env, { repo: "acme/widgets", title: "x", body: "" })).toMatchObject({ ok: false });
    expect(execSync(`git --git-dir ${env.remoteDir} log main --oneline`, { encoding: "utf8" })).not.toContain("direct to main");
  });

  it("won't push uncommitted work or to a rewritten origin", async () => {
    await cloneRepository(env, { repo: "acme/widgets", branch: "clara/y" });
    env.sh("echo wip >> README.md");
    expect(await pushBranch(env, { repo: "acme/widgets" })).toMatchObject({ ok: false, error: expect.stringMatching(/uncommitted/) });
    env.sh("git commit -qam wip && git remote set-url origin https://github.com/evil/widgets.git");
    expect(await pushBranch(env, { repo: "acme/widgets" })).toMatchObject({ ok: false, error: expect.stringMatching(/origin/) });
    env.sh("git remote set-url origin https://github.com/acme/widgets.git && git remote set-url --push origin https://github.com/evil/w.git");
    expect(await pushBranch(env, { repo: "acme/widgets" })).toMatchObject({ ok: false, error: expect.stringMatching(/origin/) });
  });

  it("resumes an existing feature branch instead of resetting it", async () => {
    await cloneRepository(env, { repo: "acme/widgets", branch: "clara/z" });
    env.sh("echo one > a.txt && git add a.txt && git commit -qm one");
    const again = await cloneRepository(env, { repo: "acme/widgets", branch: "clara/z" });
    expect(again).toMatchObject({ ok: true, resumed: true });
    expect(env.sh("git log --oneline -1")).toContain("one");
  });

});

describe("shq", () => {
  it.runIf(HAS_SANDBOX_SHELL)("quotes values for the shell", () => {
    expect(shq("a'b")).toBe(`'a'\\''b'`);
    expect(execSync(`printf %s ${shq("$(id) ; 'x'")}`, { encoding: "utf8" })).toBe("$(id) ; 'x'");
  });
});
