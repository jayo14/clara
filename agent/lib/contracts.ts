import { z } from "zod";

/**
 * Clara's delegation contracts. These are Clara-level types (see ARCHITECTURE.md §3.2),
 * adapted to eve: the model writes AssignmentInput, Clara's `delegate` tool resolves it
 * into an AgentAssignment, and the child answers with AgentResult as structured output.
 */

/** Every agent Clara can delegate to, with the tools its definition actually grants. */
export const SPECIALISTS = {
  developer: {
    description:
      "Software engineering: repository analysis, architecture, implementation, debugging, tests, refactoring and Git.",
    tools: [
      "bash",
      "read_file",
      "write_file",
      "edit_file",
      "glob",
      "grep",
      "web_fetch",
      "repo_clone",
      "repo_push",
      "repo_open_pr",
      "repo_checks",
      "repo_comment",
      "publish_artifact",
    ],
  },
  researcher: {
    description:
      "Web research, competitor and market intelligence, evidence collection and cited findings.",
    tools: ["web_search", "search_web", "web_fetch", "read_file", "write_file"],
  },
  "document-analyst": {
    description:
      "Documents and data: reports, spreadsheets, presentations, data cleaning, analysis and charts as real files.",
    tools: ["bash", "read_file", "write_file", "edit_file", "glob", "grep", "publish_artifact"],
  },
  operator: {
    description:
      "Uses a real web browser the user can watch: pages that need clicking, scrolling or forms, which a plain fetch can't read. Signing in, paying and final submits are the user's. Use the researcher for ordinary reading and search.",
    tools: ["computer"],
  },
  specialist: {
    description:
      "Dynamic, temporary expert whose role is set per assignment (e.g. SEO auditor, security reviewer, financial modeller). Read-only: can search, fetch and read, cannot write files or run code.",
    tools: ["web_search", "search_web", "web_fetch", "read_file", "glob", "grep"],
  },
} as const satisfies Record<string, { description: string; tools: readonly string[] }>;

export type SpecialistName = keyof typeof SPECIALISTS;
export const SPECIALIST_NAMES = Object.keys(SPECIALISTS) as [SpecialistName, ...SpecialistName[]];

/** Hard limits Clara enforces in code. Instructions mirror them but never replace them. */
export const DELEGATION_LIMITS = {
  maxAssignmentsPerCall: 6,
  maxParallel: 3,
  maxDelegationsPerSession: 20,
  /** A batch this large shows its plan and starts when the user says so. */
  askToStartAt: 4,
  defaultMaxDurationMs: 10 * 60_000,
  minDurationMs: 30_000,
  maxDurationMs: 30 * 60_000,
  defaultMaxToolCalls: 40,
  maxToolCalls: 100,
} as const;

export const AssignmentInputSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{0,39}$/, "lowercase letters, digits and dashes, max 40 chars")
    .describe("Short ID, unique in this batch, used by dependsOn (e.g. 'competitors')."),
  title: z
    .string()
    .min(3)
    .max(40)
    .optional()
    .describe("Two to four words naming the job for the user's run view, e.g. 'Competitor scan'."),
  target: z.enum(SPECIALIST_NAMES).describe("Which agent does the work."),
  role: z
    .string()
    .min(3)
    .max(200)
    .optional()
    .describe("Required when target is 'specialist': the expert role to adopt, e.g. 'Senior SEO auditor'."),
  objective: z.string().min(10).max(4000).describe("What this agent must accomplish."),
  expectedOutput: z.string().min(5).max(2000).describe("What a complete answer looks like."),
  context: z
    .string()
    .max(12000)
    .optional()
    .describe("Only the context this agent needs. It never sees the conversation. No secrets."),
  allowedTools: z
    .array(z.string())
    .optional()
    .describe("Subset of the target's tools this agent should use. Defaults to all of them."),
  constraints: z.array(z.string().max(500)).max(20).optional(),
  budget: z
    .object({
      maxDurationMs: z.number().int().positive().optional(),
      maxToolCalls: z.number().int().positive().optional(),
    })
    .optional(),
  dependsOn: z
    .array(z.string())
    .max(10)
    .optional()
    .describe("IDs in this batch that must complete first; their summaries are passed in."),
});
export type AssignmentInput = z.infer<typeof AssignmentInputSchema>;

export const DelegateInputSchema = z.object({
  assignments: z.array(AssignmentInputSchema).min(1),
});
export type DelegateInput = z.infer<typeof DelegateInputSchema>;

/** The fully resolved assignment, matching the spec's AgentAssignment interface. */
export interface AgentAssignment {
  taskId: string;
  parentTaskId: string;
  id: string;
  title: string;
  target: SpecialistName;
  role: string | undefined;
  objective: string;
  expectedOutput: string;
  context: string | undefined;
  allowedTools: string[];
  constraints: string[];
  budget: { maxDurationMs: number; maxToolCalls: number };
  dependencies: string[];
}

/** What a child returns as structured output. */
export const ChildResultSchema = z.object({
  status: z.enum(["completed", "failed", "blocked"]),
  summary: z.string().describe("Two to six sentences on what was done and the outcome."),
  findings: z.array(z.string()).describe("Key results, one per item."),
  artifacts: z.array(z.string()).describe("Paths or URLs of files actually created. Empty if none."),
  evidence: z.array(z.string()).describe("Sources, commands run, or checks that back the findings."),
  errors: z.array(z.string()),
  recommendations: z.array(z.string()),
});
export type ChildResult = z.infer<typeof ChildResultSchema>;

/** What Clara receives per assignment, matching the spec's AgentResult interface. */
export interface AgentResult extends ChildResult {
  taskId: string;
  id: string;
  target: SpecialistName;
  timedOut: boolean;
  durationMs: number;
  /** False when the assignment never started an agent (blocked by a failed dependency). */
  started: boolean;
  /** True when the person stopped the run from the web client before this finished. */
  stoppedByUser?: boolean;
  /** Present on anything but a completed result: what kind of failure and whether a retry can help. */
  failure?: import("./failures").FailureInfo;
}
