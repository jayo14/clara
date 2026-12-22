import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db/client";
import { type ComputerDriver, computerSession, type ComputerStep } from "./db/schema";

/** Clara's browser, as the web client shows it (ADR 0013). One row per task; the agent writes it. */

export type { ComputerDriver, ComputerStep };
export type ComputerSession = typeof computerSession.$inferSelect;

/** What the person does while they drive. Positions are fractions of the frame. */
export const PersonActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("click"), x: z.number().min(0).max(1), y: z.number().min(0).max(1) }),
  z.object({ type: z.literal("type"), text: z.string().min(1).max(2000) }),
  z.object({ type: z.literal("key"), key: z.string().regex(/^(Enter|Tab|Escape|Backspace|Delete|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Home|End|PageUp|PageDown)$/) }),
  z.object({ type: z.literal("scroll"), dy: z.number().min(-5000).max(5000) }),
  z.object({ type: z.literal("open"), url: z.string().max(2000) }),
  z.object({ type: z.literal("back") }),
]);
export type PersonAction = z.infer<typeof PersonActionSchema>;

export const ComputerSignalSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("take") }),
  z.object({ type: z.literal("resume") }),
  z.object({ type: z.literal("act"), action: PersonActionSchema }),
]);
export type ComputerSignal = z.infer<typeof ComputerSignalSchema>;

const MAX_STEPS = 40;

/** Marks what was active as done and starts `label`, keeping steps Clara listed ahead of time. */
export function advanceSteps(steps: readonly ComputerStep[], label: string, plan?: readonly string[]): ComputerStep[] {
  const past = steps.filter((s) => s.state !== "pending").map((s) => (s.state === "active" ? { ...s, state: "done" as const } : s));
  const ahead = plan ? plan.map((l) => ({ label: l, state: "pending" as const })) : steps.filter((s) => s.state === "pending");
  const rest = ahead.filter((s) => s.label !== label);
  const last = past.at(-1);
  // The same step again (a second click for one goal) isn't a new line.
  const done = last?.label === label && last.state === "done" ? past.slice(0, -1) : past;
  return [...done, { label, state: "active" as const }, ...rest].slice(-MAX_STEPS);
}

export async function getComputer(db: Db, ownerId: string, sessionId: string): Promise<ComputerSession | null> {
  const [row] = await db
    .select()
    .from(computerSession)
    .where(and(eq(computerSession.sessionId, sessionId), eq(computerSession.ownerId, ownerId)));
  return row ?? null;
}

export async function openComputer(db: Db, ownerId: string, sessionId: string): Promise<ComputerSession> {
  await db
    .insert(computerSession)
    .values({ sessionId, ownerId })
    .onConflictDoUpdate({ target: computerSession.sessionId, set: { status: "active", updatedAt: new Date() }, setWhere: eq(computerSession.ownerId, ownerId) });
  const row = await getComputer(db, ownerId, sessionId);
  if (!row) throw new Error("This task's computer belongs to someone else.");
  return row;
}

export type ComputerPatch = Partial<Pick<ComputerSession, "driver" | "status" | "url" | "title" | "waitingFor" | "steps" | "pointer" | "frame" | "frameAt">>;

export async function patchComputer(db: Db, ownerId: string, sessionId: string, patch: ComputerPatch): Promise<void> {
  await db
    .update(computerSession)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(computerSession.sessionId, sessionId), eq(computerSession.ownerId, ownerId)));
}

/** Ends the computer with the work: nothing is left active or waiting. */
export async function closeComputer(db: Db, ownerId: string, sessionId: string): Promise<void> {
  const row = await getComputer(db, ownerId, sessionId);
  if (!row) return;
  await patchComputer(db, ownerId, sessionId, {
    status: "closed",
    driver: "clara",
    waitingFor: null,
    steps: row.steps.filter((s) => s.state !== "pending").map((s) => (s.state === "active" ? { ...s, state: "done" } : s)),
  });
}
