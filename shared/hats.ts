import { and, eq } from "drizzle-orm";
import type { Db } from "./db/client";
import { hatSetting } from "./db/schema";

/**
 * The hats people see in the web client, and which specialist wears each. Clara is one agent to the
 * person; `target` is the name `delegate` uses (agent/lib/contracts.ts).
 */

export type HatId = "clara" | "researcher" | "developer" | "document" | "specialist" | "designer" | "growth" | "pm";

export interface HatInfo {
  id: HatId;
  name: string;
  /** The specialist behind the hat. Absent for hats that aren't in service yet. */
  target?: string;
  blurb: string;
  /** A longer line for the hat's own page. */
  about?: string;
  toolsLabel?: string;
  skills: readonly string[];
}

export const HATS: readonly HatInfo[] = [
  {
    id: "researcher",
    name: "Researcher",
    target: "researcher",
    blurb: "Web research, competitor intelligence and cited findings.",
    about: "Clara with her glasses on and a book open. Finds sources, compares competitors and returns cited findings she can verify.",
    toolsLabel: "web_search · web_fetch",
    skills: ["competitive-intelligence", "cited-research-report"],
  },
  {
    id: "developer",
    name: "Developer",
    target: "developer",
    blurb: "Architecture, implementation, debugging, tests and Git.",
    about: "Clara at the terminal. Reads the repository, works on a branch, runs the tests and hands back a diff she has checked.",
    toolsLabel: "bash · files · web_fetch",
    skills: ["git-change-workflow"],
  },
  {
    id: "document",
    name: "Documents and data",
    target: "document-analyst",
    blurb: "Reports, spreadsheets, presentations and analysis as real files.",
    about: "Clara with a pencil and a ruler. Turns data and notes into documents, workbooks and decks, then opens each file to check it.",
    toolsLabel: "bash · files",
    skills: ["office-artifacts"],
  },
  {
    id: "specialist",
    name: "Specialist",
    target: "specialist",
    blurb: "A temporary expert with a role set per task, such as an SEO auditor.",
    about: "Clara in whatever hat the task needs. The role is set for one job, she can only read and search, and it ends with the job.",
    toolsLabel: "read-only · search",
    skills: [],
  },
  { id: "designer", name: "Product and UX", blurb: "Requirements, user journeys, wireframes and design reviews.", skills: [] },
  { id: "growth", name: "Growth", blurb: "Lead research, outreach, campaigns and funnels.", skills: [] },
  { id: "pm", name: "Project manager", blurb: "Planning, decomposition, milestones and tracking.", skills: [] },
];

export const hatById = (id: string): HatInfo | undefined => HATS.find((h) => h.id === id);

/** The hat a specialist wears. The operator drives Clara's computer with her reading glasses on. */
export function hatFor(target: string): HatId {
  if (target === "operator") return "researcher";
  return HATS.find((h) => h.target === target)?.id ?? "clara";
}

export interface HatPreferences {
  instructions: string;
  maxToolCalls: number | null;
  maxDurationMs: number | null;
}

export const NO_HAT_PREFERENCES: HatPreferences = { instructions: "", maxToolCalls: null, maxDurationMs: null };
export const MAX_HAT_INSTRUCTIONS = 2000;

/** The most any assignment may use, whatever a person or the model asks for. */
export const HAT_CEILINGS = { maxToolCalls: 100, maxDurationMs: 30 * 60_000, minToolCalls: 5, minDurationMs: 60_000 } as const;

export async function getHatPreferences(db: Db, ownerId: string, target: string): Promise<HatPreferences> {
  const [row] = await db
    .select()
    .from(hatSetting)
    .where(and(eq(hatSetting.ownerId, ownerId), eq(hatSetting.target, target)));
  return row ? { instructions: row.instructions, maxToolCalls: row.maxToolCalls, maxDurationMs: row.maxDurationMs } : NO_HAT_PREFERENCES;
}

export async function allHatPreferences(db: Db, ownerId: string): Promise<Record<string, HatPreferences>> {
  const rows = await db.select().from(hatSetting).where(eq(hatSetting.ownerId, ownerId));
  return Object.fromEntries(
    rows.map((r) => [r.target, { instructions: r.instructions, maxToolCalls: r.maxToolCalls, maxDurationMs: r.maxDurationMs }]),
  );
}

export async function saveHatPreferences(db: Db, ownerId: string, target: string, prefs: HatPreferences): Promise<void> {
  if (!HATS.some((h) => h.target === target)) throw new Error("That hat isn't in service yet.");
  const clamp = (value: number | null, min: number, max: number) => (value === null ? null : Math.round(Math.min(max, Math.max(min, value))));
  const values = {
    instructions: prefs.instructions.trim().slice(0, MAX_HAT_INSTRUCTIONS),
    maxToolCalls: clamp(prefs.maxToolCalls, HAT_CEILINGS.minToolCalls, HAT_CEILINGS.maxToolCalls),
    maxDurationMs: clamp(prefs.maxDurationMs, HAT_CEILINGS.minDurationMs, HAT_CEILINGS.maxDurationMs),
  };
  await db
    .insert(hatSetting)
    .values({ ownerId, target, ...values })
    .onConflictDoUpdate({ target: [hatSetting.ownerId, hatSetting.target], set: { ...values, updatedAt: new Date() } });
}
