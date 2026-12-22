import type { AgentAssignment, AgentResult } from "./contracts";
import type { HatLimits } from "./hats";

/**
 * Steps that keep `agent_run` in line with what `delegate` does. Recording is for the web client: a
 * run without a signed-in person or a database skips it, and a failed write never fails the work.
 */

const enabled = (ownerId: string | undefined): ownerId is string => Boolean(ownerId && process.env.DATABASE_URL);

async function load() {
  const [{ getDb }, tasks] = await Promise.all([import("../../shared/db/client"), import("../../shared/tasks")]);
  return { db: await getDb(), tasks };
}

async function quietly(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    console.warn("clara: couldn't record an agent run", error instanceof Error ? error.message : error);
  }
}

/** What the person set for each hat. Falls back to Clara's own limits, which always apply. */
export async function loadHats(ownerId: string | undefined): Promise<Record<string, HatLimits>> {
  "use step";
  if (!enabled(ownerId)) return {};
  try {
    const [{ getDb }, { allHatPreferences }] = await Promise.all([import("../../shared/db/client"), import("../../shared/hats")]);
    return await allHatPreferences(await getDb(), ownerId);
  } catch {
    return {};
  }
}

export async function recordBatch(ownerId: string | undefined, sessionId: string, callId: string, waves: AgentAssignment[][]): Promise<void> {
  "use step";
  if (!enabled(ownerId)) return;
  await quietly(async () => {
    const { db, tasks } = await load();
    await tasks.recordRuns(
      db,
      ownerId,
      sessionId,
      callId,
      waves.flatMap((wave, w) =>
        wave.map((a, i) => ({
          assignmentId: a.id,
          target: a.target,
          role: a.role,
          title: a.title,
          objective: a.objective,
          dependsOn: a.dependencies,
          wave: w,
          position: w * 100 + i,
          maxToolCalls: a.budget.maxToolCalls,
          maxDurationMs: a.budget.maxDurationMs,
        })),
      ),
    );
  });
}

export async function recordStart(ownerId: string | undefined, callId: string, assignmentId: string): Promise<void> {
  "use step";
  if (!enabled(ownerId)) return;
  await quietly(async () => {
    const { db, tasks } = await load();
    await tasks.startRun(db, ownerId, tasks.runId(callId, assignmentId));
  });
}

export async function recordFinish(ownerId: string | undefined, sessionId: string, callId: string, result: AgentResult): Promise<void> {
  "use step";
  if (!enabled(ownerId)) return;
  await quietly(async () => {
    const { db, tasks } = await load();
    await tasks.finishRun(db, ownerId, tasks.runId(callId, result.id), {
      status: result.stoppedByUser ? "stopped" : result.status,
      summary: result.summary,
      result: { findings: result.findings, evidence: result.evidence, artifacts: result.artifacts, errors: result.errors },
    });
    if (result.target === "operator") await (await import("../../shared/computer")).closeComputer(db, ownerId, sessionId);
  });
}

export async function recordVerified(ownerId: string | undefined, callId: string, unpublished: string[]): Promise<void> {
  "use step";
  if (!enabled(ownerId)) return;
  await quietly(async () => {
    const { db, tasks } = await load();
    await tasks.verifyRuns(db, ownerId, callId, unpublished);
  });
}
