import { describe, expect, it } from "vitest";
import type { AgentResult } from "../agent/lib/contracts";
import {
  classifyFailure,
  exhaustedAssignments,
  MAX_ATTEMPTS_PER_ASSIGNMENT,
  startedAssignmentIds,
  withFailure,
} from "../agent/lib/failures";

function result(over: Partial<AgentResult>): AgentResult {
  return {
    taskId: "t",
    id: "a",
    target: "researcher",
    status: "failed",
    summary: "",
    findings: [],
    artifacts: [],
    evidence: [],
    errors: [],
    recommendations: [],
    timedOut: false,
    durationMs: 10,
    started: true,
    ...over,
  };
}

describe("classifyFailure", () => {
  it("leaves completed results alone", () => {
    expect(classifyFailure(result({ status: "completed" }))).toBeNull();
    expect(withFailure(result({ status: "completed" })).failure).toBeUndefined();
  });

  it.each([
    [{ started: false, status: "blocked" as const }, "dependency", false],
    [{ timedOut: true, errors: ["timeout"] }, "timeout", false],
    [{ errors: ["MODEL_AUTHORIZATION_FAILED: Vercel AI Gateway rejected the credential."] }, "model_access", false],
    [{ status: "blocked" as const, errors: ["needs the customer list"] }, "needs_input", false],
    [{ errors: ["missing structured result"] }, "no_structured_result", true],
    [{ errors: ["429 rate limit exceeded"] }, "transient", true],
    [{ errors: ["fetch failed: ECONNRESET"] }, "transient", true],
    [{ errors: ["tests still fail after the change"] }, "task", false],
  ])("classifies %j as %s", (over, kind, retryable) => {
    expect(classifyFailure(result(over))).toMatchObject({ kind, retryable });
  });
});

describe("retry bound", () => {
  it("finds assignments that used up their attempts", () => {
    const input = { assignments: [{ id: "a" }, { id: "b" }] };
    expect(exhaustedAssignments(input, { a: MAX_ATTEMPTS_PER_ASSIGNMENT, b: 1 })).toEqual(["a"]);
    expect(exhaustedAssignments(input, {})).toEqual([]);
    expect(exhaustedAssignments("nonsense", { a: 9 })).toEqual([]);
  });

  it("counts only assignments that started an agent", () => {
    const output = { results: [{ id: "a", started: true }, { id: "b", started: false }, { nope: 1 }] };
    expect(startedAssignmentIds(output)).toEqual(["a"]);
    expect(startedAssignmentIds(null)).toEqual([]);
  });
});
