import type { SandboxSession } from "eve/sandbox";
import { gitAuthEnv, redact } from "../../shared/github";
import type { CommandResult, RepoShell } from "./repo-workspace";
import { baseNetworkPolicy, githubLeasePolicy, supportsNetworkPolicy } from "./sandbox-policy";

/**
 * Runs workspace commands in the session sandbox and delivers the user's GitHub credential
 * to the commands that need it:
 *
 * - Vercel Sandbox (production): a firewall lease adds the Authorization header to
 *   github.com requests while one command runs, then the base policy is restored. The token
 *   never enters a sandbox process.
 * - Docker and other local providers (development only): the header is passed to that one
 *   `git` process through GIT_CONFIG_* environment variables, never written to disk.
 *
 * Every output is scrubbed of the token before it reaches the model.
 */
const activeLeases = new Map<string, number>();

export function sandboxRepoShell(sandbox: SandboxSession, token: string, leaseKey: string): RepoShell {
  const scrub = (result: CommandResult): CommandResult => ({
    exitCode: result.exitCode,
    stdout: redact(result.stdout, token).slice(-20_000),
    stderr: redact(result.stderr, token).slice(-20_000),
  });

  return {
    async run(command, options) {
      if (!options?.authenticated) return scrub(await sandbox.run({ command }));

      if (!supportsNetworkPolicy(sandbox)) {
        return scrub(await sandbox.run({ command, env: gitAuthEnv(token) }));
      }

      activeLeases.set(leaseKey, (activeLeases.get(leaseKey) ?? 0) + 1);
      try {
        await sandbox.setNetworkPolicy(githubLeasePolicy(token), { persist: false });
        return scrub(await sandbox.run({ command, env: { GIT_TERMINAL_PROMPT: "0" } }));
      } finally {
        const remaining = (activeLeases.get(leaseKey) ?? 1) - 1;
        if (remaining <= 0) {
          activeLeases.delete(leaseKey);
          await sandbox.setNetworkPolicy(baseNetworkPolicy);
        } else {
          activeLeases.set(leaseKey, remaining);
        }
      }
    },
  };
}
