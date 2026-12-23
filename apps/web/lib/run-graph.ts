import type { HatId } from "@shared/hats";
import { wideItemsOf } from "../../../shared/wide";
import type { RunView, Work } from "./work-types";

/* Lays a batch of agents out as the run view draws it. Pure. */

export type NodeState = "planned" | "waiting" | "working" | "done" | "failed";

export interface RunNode {
  id: string;
  title: string;
  hat: HatId;
  detail: string;
  state: NodeState;
  /** 0 to 1, for a job that is running. */
  progress?: number;
  column: number;
  row: number;
  needs: readonly string[];
  /** The agent behind it. Clara's own steps have none. */
  run?: RunView;
}

export interface RunGraph {
  nodes: RunNode[];
  columns: { title: string; note: string }[];
  rows: number;
}

const COUNT = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"];
const DOES: Partial<Record<HatId, string>> = { researcher: "Gather", developer: "Build", document: "Write", designer: "Design", specialist: "Advise" };

export const NODE = { width: 152, height: 96, left: 10, top: 74, dx: 175, dy: 120 } as const;

/** Agents waiting to be approved, read from the call that asks for them. */
export function plannedRuns(callId: string, input: unknown, hatFor: (target: string) => HatId): RunView[] {
  // A wide run asks for one job per item; everything after this treats both the same.
  const wide = wideItemsOf(input);
  const target = typeof (input as { target?: unknown })?.target === "string" ? (input as { target: string }).target : "researcher";
  const list = wide.length > 0 ? wide.map((w): Record<string, unknown> => ({ id: w.id, title: w.title, objective: w.objective, target })) : typeof input === "object" && input !== null && Array.isArray((input as { assignments?: unknown }).assignments) ? (input as { assignments: Record<string, unknown>[] }).assignments : [];
  const jobs = list.filter((a) => typeof a?.id === "string").map((a) => ({ id: a.id as string, needs: Array.isArray(a.dependsOn) ? a.dependsOn.filter((d): d is string => typeof d === "string") : [], a }));
  const depth = (id: string, seen: readonly string[] = []): number => {
    const job = jobs.find((j) => j.id === id);
    if (!job || seen.includes(id) || job.needs.length === 0) return 0;
    return 1 + Math.max(...job.needs.map((n) => depth(n, [...seen, id])));
  };
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return jobs.map(({ id, needs, a }, position) => ({
    id: `${callId}:${id}`,
    callId,
    assignmentId: id,
    target: text(a.target) as RunView["target"],
    hat: hatFor(text(a.target)),
    role: text(a.role) || null,
    title: text(a.title) || id.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()),
    objective: text(a.objective),
    dependsOn: needs,
    wave: depth(id),
    position,
    maxToolCalls: 0,
    maxDurationMs: 0,
    status: "waiting",
    verified: null,
    summary: null,
    createdAt: "",
    startedAt: null,
    finishedAt: null,
  }));
}

const STATES: Record<RunView["status"], NodeState> = { waiting: "waiting", running: "working", completed: "done", failed: "failed", blocked: "failed", stopped: "failed" };

/** So many jobs at once that a flow with one box each stops being readable. */
export const isWide = (runs: readonly RunView[]) => runs.length > 6 && runs.every((r) => r.wave === 0);

/** One job sits in the middle, two at the ends, more fill the rows from the top. */
const rowOf = (index: number, count: number) => (count === 1 ? 1 : count === 2 ? index * 2 : index);

export function runGraph(runs: readonly RunView[], opts: { planned: boolean; waitingForPerson: boolean; over: boolean; detail: (run: RunView) => { text: string; progress?: number } }): RunGraph {
  const waves = [...new Set(runs.map((r) => r.wave))].sort((a, b) => a - b).map((w) => runs.filter((r) => r.wave === w));
  const nodes: RunNode[] = waves.flatMap((wave, column) =>
    wave.map((run, i) => {
      const { text, progress } = opts.detail(run);
      return { id: run.assignmentId, title: run.title, hat: run.hat, detail: text, state: opts.planned ? "planned" : STATES[run.status], progress, column, row: rowOf(i, wave.length), needs: run.dependsOn, run };
    }),
  );
  const last = waves.length;
  const ends = runs.filter((r) => !runs.some((o) => o.dependsOn.includes(r.assignmentId))).map((r) => r.assignmentId);
  const checked = runs.filter((r) => r.verified !== null);
  const settled = runs.every((r) => STATES[r.status] === "done" || STATES[r.status] === "failed");
  const pending: NodeState = opts.planned ? "planned" : "waiting";
  nodes.push(
    {
      id: "clara:check",
      title: "Verify the results",
      hat: "clara",
      detail: checked.length > 0 ? (checked.every((r) => r.verified) ? "Checked against the request" : "Found gaps") : "Each result checked",
      state: opts.planned ? "planned" : checked.length > 0 ? (checked.every((r) => r.verified) ? "done" : "failed") : settled ? "working" : "waiting",
      column: last,
      row: 1,
      needs: ends,
    },
    { id: "clara:ask", title: "Your OK to send", hat: "clara", detail: opts.waitingForPerson && settled ? "Waiting for you" : opts.over && !opts.planned ? "Nothing left to ask" : "Asks before sending", state: opts.waitingForPerson && settled ? "working" : opts.over && !opts.planned ? "done" : pending, column: last, row: 2, needs: ["clara:check"] },
  );
  const titles = waves.map((wave) => DOES[mostCommon(wave.map((r) => r.hat))] ?? "Work");
  const columns = waves.map((wave, i) => ({
    title: `${i + 1} · ${titles[i]}`,
    note: i === 0 ? (wave.length === 1 ? "One job" : `${COUNT[wave.length] ?? wave.length} at once`) : wave.length === 1 ? `Waits for ${titles[i - 1]?.toLowerCase()}` : "Starts as ready",
  }));
  columns.push({ title: `${last + 1} · Check`, note: "Then you" });
  return { nodes, columns, rows: Math.max(3, ...nodes.map((n) => n.row + 1)) };
}

const mostCommon = <T,>(items: readonly T[]): T => [...items].sort((a, b) => items.filter((i) => i === b).length - items.filter((i) => i === a).length)[0] as T;

export const place = (n: Pick<RunNode, "column" | "row">) => ({ x: NODE.left + n.column * NODE.dx, y: NODE.top + n.row * NODE.dy });

export interface Link {
  key: string;
  d: string;
  /** Its source has finished, or is working on what the next agent needs. */
  active: boolean;
}

export function links(nodes: readonly RunNode[]): Link[] {
  return nodes.flatMap((to) =>
    to.needs.flatMap((id) => {
      const from = nodes.find((n) => n.id === id);
      if (!from) return [];
      const a = place(from);
      const b = place(to);
      const [x1, y1, x2, y2] = [a.x + NODE.width, a.y + NODE.height / 2, b.x, b.y + NODE.height / 2];
      return [{ key: `${id}-${to.id}`, d: `M${x1} ${y1} C${x1 + 45} ${y1} ${x2 - 45} ${y2} ${x2} ${y2}`, active: from.state === "done" || (from.state === "working" && to.run !== undefined) }];
    }),
  );
}

export function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${s % 60} s`;
  return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
}

/**
 * Time left, from how long this run's finished jobs took: each step still to come takes as long as
 * the average so far. Undefined until one job has finished.
 */
export function timeLeft(runs: readonly RunView[], now: number): number | undefined {
  const took = runs.flatMap((r) => (r.startedAt && r.finishedAt && r.status === "completed" ? [Date.parse(r.finishedAt) - Date.parse(r.startedAt)] : []));
  if (took.length === 0) return undefined;
  const average = took.reduce((a, b) => a + b, 0) / took.length;
  const waves = [...new Set(runs.map((r) => r.wave))];
  return waves.reduce((sum, w) => {
    const open = runs.filter((r) => r.wave === w && (r.status === "waiting" || r.status === "running"));
    if (open.length === 0) return sum;
    return sum + Math.max(...open.map((r) => (r.startedAt ? Math.max(average * 0.1, average - (now - Date.parse(r.startedAt))) : average)));
  }, 0);
}

/** The batch that was going when the work was read last. */
export const isOver = (work: Pick<Work, "task">, busy: boolean) => !busy && work.task?.status !== "waiting";
