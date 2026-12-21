import type { Check } from "@shared/artifacts/present";
import type { Inspection } from "@shared/artifacts/inspect";
import type { ComputerSession } from "@shared/computer";
import type { DesignItem } from "@shared/design";
import type { HatId } from "@shared/hats";
import type { RepoChange } from "@shared/repo-changes";
import type { AgentRun, TaskPlan, TaskStatus } from "@shared/tasks";
import type { ArtifactView } from "./artifacts";

/* What the task screens read from the server. Dates arrive as ISO strings. */

type Dated<T, K extends keyof T> = Omit<T, K> & { [P in K]: string | (null extends T[P] ? null : never) };

export type RunView = Dated<Pick<AgentRun, "id" | "callId" | "assignmentId" | "target" | "role" | "title" | "objective" | "dependsOn" | "wave" | "position" | "maxToolCalls" | "maxDurationMs" | "status" | "verified" | "summary" | "createdAt" | "startedAt" | "finishedAt">, "createdAt" | "startedAt" | "finishedAt"> & { hat: HatId };

export type ChangeView = Dated<Omit<RepoChange, "ownerId" | "sessionId">, "updatedAt">;

export type ComputerView = Dated<Pick<ComputerSession, "driver" | "status" | "url" | "title" | "waitingFor" | "steps" | "pointer" | "frameAt">, "frameAt">;

export interface Work {
  task: { title: string; status: TaskStatus | null; waitingFor: string | null; failure: string | null; plan: TaskPlan | null } | null;
  runs: RunView[];
  /** The latest version of each delivered file, newest first. */
  files: ArtifactView[];
  changes: ChangeView[];
  frames: number;
  computer: ComputerView | null;
  /** What this answer was built from; send it back as `since` to get 204 when nothing changed. */
  version: string;
}

export const NO_WORK: Work = { task: null, runs: [], files: [], changes: [], frames: 0, computer: null, version: "" };

export interface FileDetail {
  file: ArtifactView;
  inspection: Inspection;
  checks: Check[];
  versions: { id: string; version: number; createdAt: string }[];
  /** Cells this version changed, by sheet. Empty for a first version. */
  edited: Record<string, string[]>;
}

export interface Canvas {
  items: DesignItem[];
  version: string;
}

export interface ComputerFrame extends ComputerView {
  /** JPEG as base64. */
  frame: string | null;
}

/** The task screens: the chat with its side panel, or the chat beside one kind of work. */
export const SURFACES = ["code", "design", "slides", "doc", "sheet", "pdf"] as const;
export type Surface = (typeof SURFACES)[number];
export type View = "task" | Surface | "computer" | "run";

export const isView = (value: unknown): value is View => value === "task" || value === "computer" || value === "run" || SURFACES.includes(value as Surface);

export const SURFACE_LABELS: Record<Surface, string> = { code: "Code", design: "Design", slides: "Slides", doc: "Doc", sheet: "Sheet", pdf: "PDF" };

/** The view a file opens in. */
export function surfaceFor(format: string): Surface {
  if (format === "pptx") return "slides";
  if (format === "xlsx" || format === "csv") return "sheet";
  return format === "pdf" ? "pdf" : "doc";
}
