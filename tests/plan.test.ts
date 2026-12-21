import { describe, expect, it } from "vitest";
import { applyPlanUpdate, planProgress, PlanUpdateInputSchema, type Plan } from "../agent/lib/plan";

const step = (id: string, status: Plan["steps"][number]["status"] = "pending") => ({ id, title: `Step ${id}`, status });

describe("applyPlanUpdate", () => {
  it("needs an objective first, then keeps it", () => {
    expect(applyPlanUpdate(null, { steps: [step("a")] })).toEqual({ ok: false, error: "The first plan update needs an objective." });
    const first = applyPlanUpdate(null, { objective: "Ship the report", steps: [step("a")] });
    expect(first.ok && first.plan.revision).toBe(1);
    const second = applyPlanUpdate(first.ok ? first.plan : null, { steps: [step("a", "done"), step("b")] });
    expect(second.ok && second.plan).toMatchObject({ objective: "Ship the report", revision: 2 });
  });

  it("rejects duplicate ids and silently dropped finished steps", () => {
    expect(applyPlanUpdate(null, { objective: "x x x", steps: [step("a"), step("a")] }).ok).toBe(false);
    const current: Plan = { objective: "obj", revision: 1, steps: [step("a", "done"), step("b")] };
    const dropped = applyPlanUpdate(current, { steps: [step("b")] });
    expect(dropped).toEqual({ ok: false, error: "Keep completed steps in the plan: a." });
    expect(applyPlanUpdate(current, { steps: [step("a", "done")] }).ok).toBe(true);
  });

  it("validates input shape", () => {
    expect(PlanUpdateInputSchema.safeParse({ steps: [] }).success).toBe(false);
    expect(PlanUpdateInputSchema.safeParse({ steps: [{ id: "Bad Id", title: "abc", status: "done" }] }).success).toBe(false);
  });
});

describe("planProgress", () => {
  it("ignores skipped steps and lists active ones", () => {
    const plan: Plan = {
      objective: "obj",
      revision: 3,
      steps: [step("a", "done"), step("b", "in_progress"), step("c", "skipped"), step("d", "failed")],
    };
    expect(planProgress(plan)).toEqual({ done: 1, total: 3, failed: 1, active: ["Step b"] });
  });
});
