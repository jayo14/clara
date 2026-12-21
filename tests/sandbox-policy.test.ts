import { describe, expect, it } from "vitest";
import { applyBasePolicy, baseNetworkPolicy, githubLeasePolicy, SANDBOX_ALLOWED_HOSTS } from "../agent/lib/sandbox-policy";

describe("sandbox network policy", () => {
  it("allows only GitHub and package registries", () => {
    expect(Object.keys(baseNetworkPolicy.allow)).toEqual([...SANDBOX_ALLOWED_HOSTS]);
    expect(Object.keys(baseNetworkPolicy.allow)).not.toContain("*");
  });

  it("adds the credential only to github.com, as a header", () => {
    const policy = githubLeasePolicy("gho_abc");
    if (typeof policy === "string" || !policy.allow || Array.isArray(policy.allow)) throw new Error("unexpected shape");
    const allow = policy.allow as Record<string, unknown[]>;
    expect(JSON.stringify(allow["github.com"])).toContain(Buffer.from("x-access-token:gho_abc").toString("base64"));
    expect(JSON.stringify(allow["api.github.com"])).toBe("[]");
    expect(Object.keys(allow)).toEqual([...SANDBOX_ALLOWED_HOSTS]);
  });

  it("applies the base policy only where the provider supports it", async () => {
    const applied: unknown[] = [];
    await applyBasePolicy({ setNetworkPolicy: async (p: unknown) => void applied.push(p) } as never);
    await applyBasePolicy({} as never);
    expect(applied).toEqual([baseNetworkPolicy]);
  });
});
