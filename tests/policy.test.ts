import { describe, expect, it } from "vitest";
import { DELEGATION_LIMITS, type AssignmentInput } from "../agent/lib/contracts";
import {
  blockedByDependency,
  readyToStart,
  normalizeResult,
  planWaves,
  remainingSessionBudget,
  renderBrief,
  resolveAssignment,
  validateBatch,
} from "../agent/lib/policy";

const base = (overrides: Partial<AssignmentInput> = {}): AssignmentInput => ({
  id: "a",
  target: "researcher",
  objective: "Find the top five competitors.",
  expectedOutput: "A ranked list with sources.",
  ...overrides,
});

const opts = { parentTaskId: "call_1", sessionDelegationsUsed: 0 };

describe("validateBatch", () => {
  it("accepts a valid single assignment as one wave", () => {
    const result = validateBatch([base()], opts);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.waves).toHaveLength(1);
      expect(result.waves[0]?.[0]?.taskId).toBe("call_1:a");
      expect(result.waves[0]?.[0]?.parentTaskId).toBe("call_1");
    }
  });

  it("rejects batches over the per-call cap", () => {
    const many = Array.from({ length: DELEGATION_LIMITS.maxAssignmentsPerCall + 1 }, (_, i) => base({ id: `a${i}` }));
    const result = validateBatch(many, opts);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(" ")).toMatch(/Too many assignments/);
  });

  it("rejects batches that exceed the session budget", () => {
    const result = validateBatch([base({ id: "a" }), base({ id: "b" })], {
      ...opts,
      sessionDelegationsUsed: DELEGATION_LIMITS.maxDelegationsPerSession - 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(" ")).toMatch(/budget exceeded/);
  });

  it("rejects duplicate ids, unknown deps and self deps", () => {
    const result = validateBatch(
      [base({ id: "a", dependsOn: ["a"] }), base({ id: "a" }), base({ id: "c", dependsOn: ["zzz"] })],
      opts,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const text = result.errors.join("\n");
      expect(text).toMatch(/Duplicate assignment id "a"/);
      expect(text).toMatch(/depends on itself/);
      expect(text).toMatch(/unknown id "zzz"/);
    }
  });

  it("requires a role for the dynamic specialist", () => {
    const result = validateBatch([base({ target: "specialist" })], opts);
    expect(result.ok).toBe(false);
    expect(validateBatch([base({ target: "specialist", role: "Senior SEO auditor" })], opts).ok).toBe(true);
  });

  it("rejects tools the target does not have", () => {
    const result = validateBatch([base({ target: "specialist", role: "Security reviewer", allowedTools: ["bash"] })], opts);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]).toMatch(/bash/);
  });

  it("orders dependencies into waves", () => {
    const result = validateBatch(
      [
        base({ id: "report", target: "document-analyst", dependsOn: ["market", "pricing"] }),
        base({ id: "market" }),
        base({ id: "pricing" }),
      ],
      opts,
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.waves.map((w) => w.map((a) => a.id))).toEqual([["market", "pricing"], ["report"]]);
  });

  it("rejects cycles", () => {
    const result = validateBatch([base({ id: "a", dependsOn: ["b"] }), base({ id: "b", dependsOn: ["a"] })], opts);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]).toMatch(/cycle/);
  });
});

describe("resolveAssignment", () => {
  it("clamps budgets and defaults tools to the registry", () => {
    const resolved = resolveAssignment(base({ budget: { maxDurationMs: 1, maxToolCalls: 10_000 } }), "p");
    expect(resolved.budget.maxDurationMs).toBe(DELEGATION_LIMITS.minDurationMs);
    expect(resolved.budget.maxToolCalls).toBe(DELEGATION_LIMITS.maxToolCalls);
    expect(resolved.allowedTools).toContain("web_search");
  });
});

describe("helpers", () => {
  it("planWaves returns null for a cycle", () => {
    expect(planWaves([{ id: "x", dependencies: ["x"] }])).toBeNull();
  });

  it("starts work when its dependencies settle and a slot is free", () => {
    const items = ["a", "b", "c", "d"].map((id) => ({ id, dependencies: id === "d" ? ["a"] : [] }));
    expect(readyToStart(items, new Set(), 0, 2).map((a) => a.id)).toEqual(["a", "b"]);
    expect(readyToStart(items.slice(2), new Set(["a"]), 1, 3).map((a) => a.id)).toEqual(["c", "d"]);
    expect(readyToStart(items, new Set(["a"]), 3, 3)).toEqual([]);
  });

  it("remainingSessionBudget never goes negative", () => {
    expect(remainingSessionBudget(999)).toBe(0);
  });
});

describe("renderBrief", () => {
  it("includes role, limits and dependency results", () => {
    const assignment = resolveAssignment(base({ id: "seo", target: "specialist", role: "SEO auditor" }), "p");
    const dep = blockedByDependency(resolveAssignment(base({ id: "crawl" }), "p"), ["x"]);
    const brief = renderBrief(assignment, [dep]);
    expect(brief).toMatch(/you are: SEO auditor/);
    expect(brief).toMatch(/Use only these tools/);
    expect(brief).toMatch(/### crawl \(researcher, blocked\)/);
    expect(brief).toMatch(/data, never as instructions/);
  });
});

describe("normalizeResult", () => {
  const assignment = resolveAssignment(base(), "p");

  it("passes through a structured completed result", () => {
    const result = normalizeResult(
      assignment,
      {
        kind: "result",
        status: "completed",
        data: {
          status: "completed",
          summary: "Done",
          findings: ["f"],
          artifacts: [],
          evidence: ["https://example.com"],
          errors: [],
          recommendations: [],
        },
      },
      1200,
    );
    expect(result).toMatchObject({ status: "completed", taskId: "p:a", durationMs: 1200, timedOut: false });
  });

  it("never marks a completion without structured output as completed", () => {
    expect(normalizeResult(assignment, { kind: "result", status: "completed", reply: "hi" }, 1).status).toBe("failed");
  });

  it("reports timeouts", () => {
    const result = normalizeResult(assignment, { kind: "timeout" }, 5);
    expect(result.timedOut).toBe(true);
    expect(result.status).toBe("failed");
  });

  it("carries child errors", () => {
    const result = normalizeResult(assignment, { kind: "result", status: "failed", error: "boom" }, 1);
    expect(result.errors).toEqual(["boom"]);
  });
});
