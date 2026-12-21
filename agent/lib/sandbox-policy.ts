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

export function supportsNetworkPolicy(sandbox: SandboxSession): sandbox is PolicySandbox {
  return "setNetworkPolicy" in sandbox && typeof (sandbox as { setNetworkPolicy?: unknown }).setNetworkPolicy === "function";
}

/** Applies the base allow-list where the provider can enforce it. Safe to repeat. */
export async function applyBasePolicy(sandbox: SandboxSession): Promise<void> {
  if (supportsNetworkPolicy(sandbox)) await sandbox.setNetworkPolicy(baseNetworkPolicy);
}
