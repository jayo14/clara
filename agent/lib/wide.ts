import { z } from "zod";
import { WIDE_LIMITS, type WideItem, wideItemsOf, type WideRow } from "../../shared/wide";
import { type AgentAssignment, type AgentResult, type ChildResult, SPECIALISTS } from "./contracts";

/** The agents that can work on one item each: they read and search, and change nothing. */
export const WIDE_TARGETS = ["researcher", "specialist"] as const;

export const WideRunInputSchema = z.object({
  title: z.string().min(3).max(60).describe("Names the table and its file, e.g. 'Lagos coworking spaces'."),
  task: z
    .string()
    .min(10)
    .max(4000)
    .describe("What to do for one item, written once, with {item} where the item goes. Agents see only this, so include everything they need. No secrets."),
  items: z.array(z.string().min(1).max(500)).min(WIDE_LIMITS.minItems).max(WIDE_LIMITS.maxItems).describe("The list. One agent works on each."),
  columns: z
    .array(z.object({ name: z.string().min(1).max(40), description: z.string().min(3).max(300) }))
    .min(1)
    .max(WIDE_LIMITS.maxColumns)
    .describe("The table's columns after the item itself: what every agent must find."),
  target: z.enum(WIDE_TARGETS).default("researcher"),
  role: z.string().min(3).max(200).optional().describe("The expert role to adopt. Needed when target is 'specialist'."),
});
export type WideRunInput = z.infer<typeof WideRunInputSchema>;

export function wideProblems(input: WideRunInput, items: readonly WideItem[]): string[] {
  const errors: string[] = [];
  const names = input.columns.map((c) => c.name.trim().toLowerCase());
  if (items.length < WIDE_LIMITS.minItems) errors.push("Fewer than two different items. Do it yourself or use delegate.");
  if (new Set(names).size !== names.length) errors.push("Two columns have the same name.");
  if (input.target === "specialist" && !input.role?.trim()) errors.push("target 'specialist' needs a role.");
  return errors;
}

export function wideAssignments(input: WideRunInput, items: readonly WideItem[], callId: string): AgentAssignment[] {
  const columns = input.columns.map((c) => `- ${c.name}: ${c.description}`).join("\n");
  return items.map((i) => ({
    taskId: `${callId}:${i.id}`,
    parentTaskId: callId,
    id: i.id,
    title: i.title,
    target: input.target,
    role: input.role?.trim() || undefined,
    objective: i.objective,
    expectedOutput: `One table row for "${i.item}". Fill these columns, each with a short plain value:\n${columns}\nWrite "unknown" for anything you couldn't find. Never guess. List the page addresses you used in sources.`,
    context: undefined,
    allowedTools: [...SPECIALISTS[input.target].tools],
    constraints: ["Work on this item only. Other agents have the others."],
    budget: { maxDurationMs: WIDE_LIMITS.maxDurationMs, maxToolCalls: WIDE_LIMITS.maxToolCalls },
    dependencies: [],
  }));
}

export const WideAnswerSchema = z.object({
  found: z.boolean().describe("False only when you couldn't answer any column."),
  values: z.array(z.object({ column: z.string(), value: z.string() })).describe("One entry per column."),
  sources: z.array(z.string()).describe("Addresses of the pages you used."),
  note: z.string().describe("One or two sentences: what you found, or why you couldn't."),
});
export type WideAnswer = z.infer<typeof WideAnswerSchema>;

/** The same shape every other agent answers in, so the run view and the records work unchanged. */
export function answerToResult(answer: WideAnswer): ChildResult {
  return {
    status: answer.found ? "completed" : "failed",
    summary: answer.note,
    findings: answer.values.map((v) => `${v.column}: ${v.value}`),
    artifacts: [],
    evidence: answer.sources,
    errors: answer.found ? [] : ["nothing found"],
    recommendations: [],
  };
}

/** Puts an agent's answer under the columns that were asked for, whatever case it used. */
export function toRow(item: string, columns: readonly string[], result: AgentResult | undefined): WideRow {
  const found = new Map(
    (result?.findings ?? []).map((f) => {
      const at = f.indexOf(": ");
      return [f.slice(0, at).trim().toLowerCase(), f.slice(at + 2).trim()] as const;
    }),
  );
  const ok = result?.status === "completed";
  return {
    item,
    ok,
    values: ok ? Object.fromEntries(columns.map((c) => [c, found.get(c.trim().toLowerCase()) || "unknown"])) : {},
    sources: (result?.evidence ?? []).filter((s) => /^https?:\/\//.test(s)),
    ...(ok ? {} : { problem: result?.summary ?? "Never ran." }),
  };
}

/** Rules for starting a wide run, on top of the general ones. Undefined means go ahead. */
export function wideApproval(toolInput: unknown, usedAgents: number): { type: "denied"; reason: string } | "user-approval" | undefined {
  const count = wideItemsOf(toolInput).length;
  if (usedAgents + count > WIDE_LIMITS.maxAgentsPerSession) {
    return {
      type: "denied",
      reason: `This chat has used ${usedAgents} of its ${WIDE_LIMITS.maxAgentsPerSession} wide-run agents, and this needs ${count}. Shorten the list or tell the user what is left.`,
    };
  }
  return count >= WIDE_LIMITS.askToStartAt ? "user-approval" : undefined;
}
