import { describe, expect, it, vi } from "vitest";

vi.mock("eve/context", () => ({ defineState: () => ({ get: () => ({ spawned: 0, calls: 0 }), update: () => {} }) }));

const { recordAttempts, requestedAssignments, spawnedFromOutput } = await import("../agent/lib/ledger");

describe("ledger helpers", () => {
  it("reads spawned counts defensively", () => {
    expect(spawnedFromOutput({ spawned: 3 })).toBe(3);
    expect(spawnedFromOutput({ spawned: -1 })).toBe(0);
    expect(spawnedFromOutput("nope")).toBe(0);
    expect(spawnedFromOutput(undefined)).toBe(0);
  });

  it("counts requested assignments", () => {
    expect(requestedAssignments({ assignments: [{}, {}] })).toBe(2);
    expect(requestedAssignments({})).toBe(0);
  });

  it("records attempts per assignment, tolerating older ledgers", () => {
    expect(recordAttempts(undefined, ["a"])).toEqual({ a: 1 });
    expect(recordAttempts({ a: 1 }, ["a", "b"])).toEqual({ a: 2, b: 1 });
  });
});
