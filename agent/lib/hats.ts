import type { AgentAssignment } from "./contracts";

/**
 * A person's changes to a hat (Agents → Edit the hat), applied to each assignment. They can lower the
 * time and tool-call ceilings and add standing instructions; they can't raise a limit or add a tool.
 */
export interface HatLimits {
  instructions: string;
  maxToolCalls: number | null;
  maxDurationMs: number | null;
}

export function applyHat(assignment: AgentAssignment, hat: HatLimits | undefined): AgentAssignment {
  if (!hat) return assignment;
  const instructions = hat.instructions.trim();
  return {
    ...assignment,
    constraints: instructions ? [...assignment.constraints, `The user's standing instructions for this role: ${instructions}`] : assignment.constraints,
    budget: {
      maxDurationMs: Math.min(assignment.budget.maxDurationMs, hat.maxDurationMs ?? Number.POSITIVE_INFINITY),
      maxToolCalls: Math.min(assignment.budget.maxToolCalls, hat.maxToolCalls ?? Number.POSITIVE_INFINITY),
    },
  };
}
