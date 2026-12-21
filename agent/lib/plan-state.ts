import { defineState } from "eve/context";
import type { Plan } from "./plan";

/** The session's current plan. Root session only: state never crosses to subagents. */
export const planState = defineState<Plan | null>("clara.plan", () => null);
