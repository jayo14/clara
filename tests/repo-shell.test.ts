import { describe, expect, it } from "vitest";
import { sandboxRepoShell } from "../agent/lib/repo-shell";
import { baseNetworkPolicy } from "../agent/lib/sandbox-policy";

const TOKEN = "gho_supersecret";

function fakeSandbox(withPolicy: boolean) {
  const log: Array<{ kind: string; value: unknown }> = [];
  const sandbox: Record<string, unknown> = {
    run: async (opts: { command: string; env?: Record<string, string> }) => {
      log.push({ kind: "run", value: opts });
      return { exitCode: 1, stdout: `remote: token ${TOKEN}`, stderr: "" };
    },
  };
  if (withPolicy) {
    sandbox.setNetworkPolicy = async (policy: unknown, options?: unknown) => void log.push({ kind: "policy", value: { policy, options } });
  }
  return { sandbox: sandbox as never, log };
}

describe("sandboxRepoShell", () => {
  it("leases the credential at the firewall and restores the base policy", async () => {
    const { sandbox, log } = fakeSandbox(true);
    const result = await sandboxRepoShell(sandbox, TOKEN, "s1").run("git push", { authenticated: true });
    expect(log.map((l) => l.kind)).toEqual(["policy", "run", "policy"]);
    expect(JSON.stringify(log[1])).not.toContain(TOKEN);
    expect((log[2]?.value as { policy: unknown }).policy).toEqual(baseNetworkPolicy);
    expect(result.stdout).not.toContain(TOKEN);
  });

  it("falls back to per-command git config where the provider has no firewall", async () => {
    const { sandbox, log } = fakeSandbox(false);
    await sandboxRepoShell(sandbox, TOKEN, "s2").run("git fetch", { authenticated: true });
    const env = (log[0]?.value as { env: Record<string, string> }).env;
    expect(env.GIT_CONFIG_KEY_0).toBe("http.https://github.com/.extraheader");
  });

  it("never adds credentials to ordinary commands", async () => {
    const { sandbox, log } = fakeSandbox(true);
    await sandboxRepoShell(sandbox, TOKEN, "s3").run("git status");
    expect(log).toHaveLength(1);
    expect((log[0]?.value as { env?: unknown }).env).toBeUndefined();
  });
});
