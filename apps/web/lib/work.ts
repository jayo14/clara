import "server-only";
import { createHash } from "node:crypto";
import { listArtifacts } from "@shared/artifacts/registry";
import { getComputer, type ComputerSession } from "@shared/computer";
import type { Db } from "@shared/db/client";
import { listDesign } from "@shared/design";
import { hatFor } from "@shared/hats";
import { repoChanges } from "@shared/repo-changes";
import { runsForSession, taskFor } from "@shared/tasks";
import { toView } from "./artifacts";
import type { Canvas, ComputerView, Work } from "./work-types";

const versionOf = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("base64url").slice(0, 16);

const iso = (d: Date | null) => d?.toISOString() ?? null;

export function computerView(c: ComputerSession): ComputerView {
  const { driver, status, url, title, waitingFor, steps, pointer } = c;
  return { driver, status, url, title, waitingFor, steps, pointer, frameAt: iso(c.frameAt) };
}

/** Everything a task's screens show besides the conversation itself. Only the owner's rows. */
export async function loadWork(db: Db, ownerId: string, sessionId: string): Promise<Work> {
  const [task, runs, files, changes, design, computer] = await Promise.all([
    taskFor(db, ownerId, sessionId),
    runsForSession(db, ownerId, sessionId),
    listArtifacts(db, ownerId, { sessionId, latestOnly: true }),
    repoChanges(db, ownerId, sessionId),
    listDesign(db, ownerId, sessionId),
    getComputer(db, ownerId, sessionId),
  ]);
  const work: Omit<Work, "version"> = {
    task,
    runs: runs.map((r) => ({
      id: r.id,
      callId: r.callId,
      assignmentId: r.assignmentId,
      target: r.target,
      hat: hatFor(r.target),
      role: r.role,
      title: r.title,
      objective: r.objective,
      dependsOn: r.dependsOn,
      wave: r.wave,
      position: r.position,
      maxToolCalls: r.maxToolCalls,
      maxDurationMs: r.maxDurationMs,
      status: r.status,
      verified: r.verified,
      summary: r.summary,
      createdAt: r.createdAt.toISOString(),
      startedAt: iso(r.startedAt),
      finishedAt: iso(r.finishedAt),
    })),
    files: await Promise.all(files.map(toView)),
    changes: changes.map(({ ownerId: _owner, sessionId: _session, updatedAt, ...c }) => ({ ...c, updatedAt: updatedAt.toISOString() })),
    frames: design.filter((i) => i.data.kind === "frame").length,
    computer: computer ? computerView(computer) : null,
  };
  return { ...work, version: versionOf(work) };
}

export async function loadCanvas(db: Db, ownerId: string, sessionId: string): Promise<Canvas> {
  const items = await listDesign(db, ownerId, sessionId);
  return { items, version: versionOf(items) };
}
