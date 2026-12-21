import { z } from "zod";

/**
 * Clara's working plan for the current objective (milestone 2c). Pure: the state slot
 * lives in plan-state.ts and the tool in agent/tools/plan_update.ts. The web client
 * renders the tool's output as a checklist.
 */

export const PLAN_LIMITS = { maxSteps: 20 } as const;

export const StepStatusSchema = z.enum(["pending", "in_progress", "done", "failed", "skipped"]);
export type StepStatus = z.infer<typeof StepStatusSchema>;

export const PlanStepSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/, "lowercase letters, digits and dashes, max 40 chars"),
  title: z.string().min(3).max(160),
  status: StepStatusSchema,
  verification: z.string().max(400).optional().describe("How you will check this step is really done."),
  note: z.string().max(600).optional().describe("Outcome, blocker or why it was skipped."),
});
export type PlanStep = z.infer<typeof PlanStepSchema>;

export const PlanUpdateInputSchema = z.object({
  objective: z
    .string()
    .min(3)
    .max(600)
    .optional()
    .describe("The objective in one or two sentences. Required on the first update; omit to keep it."),
  steps: z
    .array(PlanStepSchema)
    .min(1)
    .max(PLAN_LIMITS.maxSteps)
    .describe("The whole plan, every step, in order. This replaces the previous list."),
});
export type PlanUpdateInput = z.infer<typeof PlanUpdateInputSchema>;

export interface Plan {
  objective: string;
  steps: PlanStep[];
  revision: number;
}

export type PlanUpdateResult = { ok: true; plan: Plan } | { ok: false; error: string };

export function applyPlanUpdate(current: Plan | null, input: PlanUpdateInput): PlanUpdateResult {
  const objective = input.objective ?? current?.objective;
  if (!objective) return { ok: false, error: "The first plan update needs an objective." };

  const ids = new Set<string>();
  for (const step of input.steps) {
    if (ids.has(step.id)) return { ok: false, error: `Step id "${step.id}" is used twice.` };
    ids.add(step.id);
  }

  // A finished step can't silently disappear: drop it only by marking it skipped.
  const dropped = (current?.steps ?? []).filter((s) => s.status === "done" && !ids.has(s.id)).map((s) => s.id);
  if (dropped.length > 0) {
    return { ok: false, error: `Keep completed steps in the plan: ${dropped.join(", ")}.` };
  }

  return { ok: true, plan: { objective, steps: input.steps, revision: (current?.revision ?? 0) + 1 } };
}

export function planProgress(plan: Plan): { done: number; total: number; failed: number; active: string[] } {
  const counted = plan.steps.filter((s) => s.status !== "skipped");
  return {
    done: counted.filter((s) => s.status === "done").length,
    total: counted.length,
    failed: counted.filter((s) => s.status === "failed").length,
    active: plan.steps.filter((s) => s.status === "in_progress").map((s) => s.title),
  };
}
