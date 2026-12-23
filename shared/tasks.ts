import { and, asc, desc, eq, gte, inArray, sql } from "drizzle-orm";
import type { Db } from "./db/client";
import { agentRun, type AgentRunStatus, chat, type TaskPlan, type TaskStatus } from "./db/schema";
import { type HatId, hatFor } from "./hats";

/**
 * Tasks as people see them: a chat, where it stands, and which hats worked on it. eve owns the
 * conversation; the agent keeps these rows current (agent/hooks/task-record.ts, agent/tools/delegate.ts).
 */

export type { AgentRunStatus, TaskPlan, TaskStatus };

const UNTITLED = "New conversation";

export interface TaskPatch {
  status?: TaskStatus;
  waitingFor?: string | null;
  failure?: string | null;
  plan?: TaskPlan;
}

/** Updates the owner's task, creating its row when the web client hasn't recorded the chat yet. */
export async function updateTask(db: Db, ownerId: string, sessionId: string, patch: TaskPatch): Promise<void> {
  await db
    .insert(chat)
    .values({ sessionId, ownerId, title: UNTITLED, ...patch })
    .onConflictDoUpdate({ target: chat.sessionId, set: { ...patch, updatedAt: new Date() }, setWhere: eq(chat.ownerId, ownerId) });
}

export interface NewRun {
  assignmentId: string;
  target: string;
  role?: string;
  title: string;
  objective: string;
  dependsOn: string[];
  wave: number;
  position: number;
  maxToolCalls: number;
  maxDurationMs: number;
}

export const runId = (callId: string, assignmentId: string) => `${callId}:${assignmentId}`;

/** Records a batch before any of it starts, so the plan can be shown. Safe to replay. */
export async function recordRuns(db: Db, ownerId: string, sessionId: string, callId: string, runs: readonly NewRun[]): Promise<void> {
  if (runs.length === 0) return;
  const earlier = await db
    .select({ assignmentId: agentRun.assignmentId })
    .from(agentRun)
    .where(and(eq(agentRun.ownerId, ownerId), eq(agentRun.sessionId, sessionId), sql`${agentRun.callId} <> ${callId}`));
  await db
    .insert(agentRun)
    .values(
      runs.map((r) => ({
        ...r,
        id: runId(callId, r.assignmentId),
        ownerId,
        sessionId,
        callId,
        attempt: 1 + earlier.filter((e) => e.assignmentId === r.assignmentId).length,
      })),
    )
    .onConflictDoNothing();
}

export async function startRun(db: Db, ownerId: string, id: string): Promise<void> {
  await db
    .update(agentRun)
    .set({ status: "running", startedAt: new Date() })
    .where(and(eq(agentRun.id, id), eq(agentRun.ownerId, ownerId)));
}

export interface RunOutcome {
  status: Exclude<AgentRunStatus, "waiting" | "running">;
  summary: string;
  result: { findings: string[]; evidence: string[]; artifacts: string[]; errors: string[] };
}

export async function finishRun(db: Db, ownerId: string, id: string, outcome: RunOutcome): Promise<void> {
  await db
    .update(agentRun)
    .set({ status: outcome.status, summary: outcome.summary.slice(0, 4000), result: outcome.result, finishedAt: new Date() })
    .where(and(eq(agentRun.id, id), eq(agentRun.ownerId, ownerId)));
}

/** Marks a finished batch: verified means first try, completed, and every claimed file was delivered. */
export async function verifyRuns(db: Db, ownerId: string, callId: string, unpublished: readonly string[]): Promise<void> {
  const rows = await db.select().from(agentRun).where(and(eq(agentRun.callId, callId), eq(agentRun.ownerId, ownerId)));
  for (const r of rows) {
    const verified = r.status === "completed" && r.attempt === 1 && !unpublished.includes(r.assignmentId);
    await db.update(agentRun).set({ verified }).where(eq(agentRun.id, r.id));
  }
}

export interface Task {
  sessionId: string;
  title: string;
  status: TaskStatus | null;
  waitingFor: string | null;
  failure: string | null;
  /** 0 to 100 from the plan, or from finished agents when there is no plan. Null when neither says. */
  progress: number | null;
  hats: HatId[];
  updatedAt: Date;
}

/** Share of the plan that's done; without a plan, of the agents that finished. */
export function taskProgress(plan: TaskPlan | null, runs: readonly { status: AgentRunStatus }[]): number | null {
  const steps = plan?.steps.filter((s) => s.status !== "skipped") ?? [];
  if (steps.length > 0) return Math.round((steps.filter((s) => s.status === "done").length / steps.length) * 100);
  if (runs.length > 0) return Math.round((runs.filter((r) => r.status !== "waiting" && r.status !== "running").length / runs.length) * 100);
  return null;
}

/** The person's tasks, newest first. */
export async function listTasks(db: Db, ownerId: string, limit = 200): Promise<Task[]> {
  const chats = await db.select().from(chat).where(and(eq(chat.ownerId, ownerId), eq(chat.quiet, false))).orderBy(desc(chat.updatedAt)).limit(limit);
  if (chats.length === 0) return [];
  const runs = await db
    .select({ sessionId: agentRun.sessionId, target: agentRun.target, status: agentRun.status })
    .from(agentRun)
    .where(and(eq(agentRun.ownerId, ownerId), inArray(agentRun.sessionId, chats.map((c) => c.sessionId))))
    .orderBy(asc(agentRun.createdAt), asc(agentRun.position));
  return chats.map((c) => {
    const own = runs.filter((r) => r.sessionId === c.sessionId);
    const hats = [...new Set(own.filter((r) => r.status !== "waiting").map((r) => hatFor(r.target)))];
    return {
      sessionId: c.sessionId,
      title: c.title,
      status: c.status,
      waitingFor: c.waitingFor,
      failure: c.failure,
      progress: taskProgress(c.plan, own),
      hats: hats.length > 0 ? hats : ["clara"],
      updatedAt: c.updatedAt,
    };
  });
}

/** One of the person's tasks as its own screen needs it, or null when it isn't theirs. */
export async function taskFor(
  db: Db,
  ownerId: string,
  sessionId: string,
): Promise<{ title: string; status: TaskStatus | null; waitingFor: string | null; failure: string | null; plan: TaskPlan | null } | null> {
  const [row] = await db
    .select({ title: chat.title, status: chat.status, waitingFor: chat.waitingFor, failure: chat.failure, plan: chat.plan })
    .from(chat)
    .where(and(eq(chat.sessionId, sessionId), eq(chat.ownerId, ownerId)));
  return row ?? null;
}

export type TaskFilter = "all" | "active" | "waiting" | "done";

export function matchesFilter(task: Pick<Task, "status">, filter: TaskFilter): boolean {
  if (filter === "all") return true;
  if (filter === "waiting") return task.status === "waiting";
  if (filter === "active") return task.status === "planning" || task.status === "executing";
  return task.status !== "waiting" && task.status !== "planning" && task.status !== "executing";
}

export type AgentRun = typeof agentRun.$inferSelect;

export async function runsForSession(db: Db, ownerId: string, sessionId: string): Promise<AgentRun[]> {
  return db
    .select()
    .from(agentRun)
    .where(and(eq(agentRun.ownerId, ownerId), eq(agentRun.sessionId, sessionId)))
    .orderBy(asc(agentRun.createdAt), asc(agentRun.position));
}

export interface HatStats {
  thisMonth: number;
  lastMonth: number;
  /** Share of runs in the last 30 days that were verified on the first pass, or null with none. */
  verifiedPercent: number | null;
  /** Assignments finished per week over six weeks, oldest first; the last week is the current one. */
  weekly: number[];
  workingOn: { title: string; sessionId: string } | null;
  recent: { id: string; title: string; sessionId: string; status: AgentRunStatus; at: Date }[];
}

const WEEK = 7 * 24 * 60 * 60_000;

export async function hatStats(db: Db, ownerId: string, target: string, now = new Date()): Promise<HatStats> {
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const lastMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const since = new Date(Math.min(lastMonthStart.getTime(), now.getTime() - 6 * WEEK));
  const rows = await db
    .select({ run: agentRun, chatTitle: chat.title })
    .from(agentRun)
    .leftJoin(chat, eq(chat.sessionId, agentRun.sessionId))
    .where(and(eq(agentRun.ownerId, ownerId), eq(agentRun.target, target), gte(agentRun.createdAt, since)))
    .orderBy(desc(agentRun.createdAt));
  const finished = rows.filter((r) => r.run.finishedAt !== null && r.run.status !== "blocked").map((r) => r.run);
  const weekly = Array.from({ length: 6 }, (_, i) => {
    const end = now.getTime() - (5 - i) * WEEK;
    return finished.filter((r) => r.status === "completed" && r.finishedAt!.getTime() <= end && r.finishedAt!.getTime() > end - WEEK).length;
  });
  const checked = finished.filter((r) => r.verified !== null && r.finishedAt!.getTime() > now.getTime() - 30 * 24 * 60 * 60_000);
  const title = (r: (typeof rows)[number]) => (r.chatTitle && r.chatTitle !== UNTITLED ? r.chatTitle : r.run.title);
  const working = rows.find((r) => r.run.status === "running");
  const seen = new Set<string>();
  const recent = rows.filter((r) => r.run.status !== "waiting" && !seen.has(r.run.sessionId) && seen.add(r.run.sessionId)).slice(0, 8);
  return {
    thisMonth: finished.filter((r) => r.finishedAt! >= monthStart).length,
    lastMonth: finished.filter((r) => r.finishedAt! >= lastMonthStart && r.finishedAt! < monthStart).length,
    verifiedPercent: checked.length === 0 ? null : Math.round((checked.filter((r) => r.verified).length / checked.length) * 100),
    weekly,
    workingOn: working ? { title: title(working), sessionId: working.run.sessionId } : null,
    recent: recent.map((r) => ({ id: r.run.id, title: title(r), sessionId: r.run.sessionId, status: r.run.status, at: r.run.finishedAt ?? r.run.createdAt })),
  };
}
