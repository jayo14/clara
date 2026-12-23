import type { SandboxNetworkPolicy, SandboxNetworkRule, SandboxSession } from "eve/sandbox";

/**
 * Sandbox egress for Clara's workspaces (milestone 5). On providers that enforce network
 * policy (Vercel Sandbox), sandboxes may reach only GitHub and package registries. GitHub
 * credentials are added at the firewall for one command at a time, so the token never
 * enters a sandbox process.
 */

export const SANDBOX_ALLOWED_HOSTS = [
  // GitHub
  "github.com",
  "api.github.com",
  "codeload.github.com",
  "objects.githubusercontent.com",
  "raw.githubusercontent.com",
  "release-assets.githubusercontent.com",
  // Package registries and toolchains
  "registry.npmjs.org",
  "registry.yarnpkg.com",
  "nodejs.org",
  "pypi.org",
  "files.pythonhosted.org",
  "crates.io",
  "static.crates.io",
  "index.crates.io",
  "static.rust-lang.org",
  "proxy.golang.org",
  "sum.golang.org",
  "repo1.maven.org",
  "services.gradle.org",
  "plugins.gradle.org",
  "rubygems.org",
  "api.nuget.org",
  "packagist.org",
] as const;

const baseAllow: Readonly<Record<string, readonly SandboxNetworkRule[]>> = Object.fromEntries(
  SANDBOX_ALLOWED_HOSTS.map((host) => [host, [] as readonly SandboxNetworkRule[]]),
);

export const baseNetworkPolicy = { allow: baseAllow } satisfies SandboxNetworkPolicy;

/** The policy with a GitHub credential lease: requests to github.com carry the user's token. */
export function githubLeasePolicy(token: string): SandboxNetworkPolicy {
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  const lease: SandboxNetworkRule = { transform: [{ headers: { authorization: `Basic ${basic}` } }] };
  return { allow: { ...baseAllow, "github.com": [lease, ...(baseAllow["github.com"] ?? [])] } };
}

type PolicySandbox = SandboxSession & {
  setNetworkPolicy(policy: SandboxNetworkPolicy, options?: { persist?: boolean }): Promise<void>;
};

function hasPolicy(sandbox: SandboxSession): sandbox is PolicySandbox {
  return "setNetworkPolicy" in sandbox && typeof (sandbox as { setNetworkPolicy?: unknown }).setNetworkPolicy === "function";
}

/**
 * Limits a sandbox to the hosts in a policy. False when this provider can't tell hosts apart: Docker
 * takes only everything or nothing, and says so with an error. Any other failure is thrown, so a
 * provider that should enforce the list never runs without it.
 */
export async function applyHostPolicy(sandbox: SandboxSession, policy: SandboxNetworkPolicy, options?: { persist?: boolean }): Promise<boolean> {
  if (!hasPolicy(sandbox)) return false;
  try {
    await sandbox.setNetworkPolicy(policy, options);
    return true;
  } catch (error) {
    if (error instanceof Error && /supports only the "allow-all" and "deny-all" network policies/.test(error.message)) return false;
    throw error;
  }
}

/**
 * Applies the base allow-list where the provider can enforce it. Safe to repeat. With Docker on the
 * person's own machine the sandbox reaches the internet, unless CLARA_SANDBOX_NETWORK is "off".
 */
export async function applyBasePolicy(sandbox: SandboxSession, env: Record<string, string | undefined> = process.env): Promise<void> {
  const limited = await applyHostPolicy(sandbox, baseNetworkPolicy);
  if (!limited && hasPolicy(sandbox) && env.CLARA_SANDBOX_NETWORK === "off") await sandbox.setNetworkPolicy("deny-all");
}
