import { defineTool } from "eve/tools";
import { applyPlanUpdate, PlanUpdateInputSchema, planProgress } from "../lib/plan";
import { planState } from "../lib/plan-state";

export default defineTool({
  description:
    "Record or revise your plan for the current objective, so the user can follow progress. Send the whole plan each time: every step in order with its status. Call it after planning, when a step starts, finishes or fails, and when the plan changes. Not needed for quick, single-step requests.",
  inputSchema: PlanUpdateInputSchema,
  execute(input) {
    const result = applyPlanUpdate(planState.get(), input);
    if (!result.ok) return { ok: false as const, error: result.error };
    planState.update(() => result.plan);
    const progress = planProgress(result.plan);
    return { ok: true as const, plan: result.plan, progress };
  },
});
