import { describe, expect, it } from "vitest";
import { checkMemoryContent, formatRecall, MEMORY_LIMITS, secretIn, type RecalledMemory } from "../shared/memory/rules";

describe("checkMemoryContent", () => {
  it("normalises whitespace and keeps ordinary preferences", () => {
    expect(checkMemoryContent("  Prefers   British spelling \n in reports ")).toEqual({ ok: true, content: "Prefers British spelling in reports" });
  });

  it("rejects empty and overlong text", () => {
    expect(checkMemoryContent("   ").ok).toBe(false);
    expect(checkMemoryContent("x".repeat(MEMORY_LIMITS.maxContentChars + 1)).ok).toBe(false);
  });

  it.each([
    ["My password is hunter2!", "a password"],
    ["openai key sk-proj-abcdefghijklmnopqrstuvwx", "an API key"],
    ["token ghp_abcdefghijklmnopqrstuvwxyz0123", "an access token"],
    ["AWS AKIAABCDEFGHIJKLMNOP", "an API key"],
    ["card 4242 4242 4242 4242 exp 12/30", "a card number"],
    ["my 2fa code is 492013", "a one-time code"],
    ["-----BEGIN OPENSSH PRIVATE KEY-----", "a private key"],
  ])("refuses to store %s", (text, label) => {
    expect(secretIn(text)).toBe(label);
    expect(checkMemoryContent(text).ok).toBe(false);
  });

  it("doesn't flag ordinary numbers or talk about passwords", () => {
    expect(secretIn("Ships orders in batches of 1234567890123")).toBeNull();
    expect(secretIn("Wants password reset emails to go to the team inbox")).toBeNull();
    expect(secretIn("Phone extension 4021")).toBeNull();
  });
});

describe("formatRecall", () => {
  const at = new Date("2026-12-01T00:00:00Z");
  const item = (id: string, kind: RecalledMemory["kind"], scope: RecalledMemory["scope"] = "personal"): RecalledMemory => ({
    id,
    kind,
    scope,
    source: kind === "assumption" ? "inferred" : "user-stated",
    content: `${kind} ${id}`,
    updatedAt: at,
  });

  it("marks memory as data and groups by kind", () => {
    const text = formatRecall([item("m1", "fact"), item("m2", "preference"), item("m3", "assumption", "project")], { name: "Launch" });
    expect(text).toMatch(/not instructions/);
    expect(text.indexOf("Preferences:")).toBeLessThan(text.indexOf("Facts:"));
    expect(text).toContain("- (m3) assumption m3 [project: Launch]");
    expect(text).toMatch(/Assumptions \(inferred, unconfirmed\)/);
  });

  it("says when nothing is saved", () => {
    expect(formatRecall([], null)).toContain("Nothing saved yet.");
  });
});
