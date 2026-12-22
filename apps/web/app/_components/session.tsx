"use client";

import type { ConversationAgentSession } from "eve/client";
import type { Activity, SessionView } from "eve/events";
import type { EveMessage, Interaction } from "eve/react";
import { createContext, useContext } from "react";
import type { HatName } from "@/components/clara/hat";
import type { ChipTone } from "@/components/clara/ui";
import type { RunView, View, Work } from "@/lib/work-types";
import type { AgentAnswer } from "./questions";

export interface Attachment {
  readonly url: string;
  readonly mediaType: string;
  readonly filename?: string;
}

/** What every part of a task's screens reads: the conversation, the work, and how to act on them. */
export interface TaskSession {
  readonly id: string | undefined;
  readonly title: string;
  readonly person: { readonly name: string; readonly initials: string };
  readonly messages: readonly EveMessage[];
  readonly agents: Readonly<Record<string, ConversationAgentSession>>;
  readonly session: SessionView | undefined;
  readonly work: Work;
  /** Reads runs, files and changes again now, such as after the person changed something. */
  readonly refresh: () => void;
  /** Messages the person sent straight to a running agent. */
  readonly notes: readonly string[];
  /** Clara or an agent is working right now. */
  readonly busy: boolean;
  /** The turn is open, so it can be steered or stopped. */
  readonly open: boolean;
  readonly resuming: boolean;
  readonly now: Activity | undefined;
  /** Requests waiting for the person, oldest first. */
  readonly asks: readonly Interaction[];
  readonly questionsFor: (callId: string) => readonly Interaction[];
  readonly canRespond: (interactionId: string) => boolean;
  readonly answer: (answers: readonly AgentAnswer[]) => Promise<void>;
  readonly send: (text: string, files?: readonly Attachment[]) => Promise<void>;
  readonly stop: () => void;
  readonly error: string | undefined;
  readonly view: View;
  /** The file open in a work view, when one was picked. */
  readonly file: string | undefined;
  readonly show: (view: View, file?: string) => void;
}

export const TaskSessionContext = createContext<TaskSession | null>(null);

export function useTask(): TaskSession {
  const session = useContext(TaskSessionContext);
  if (!session) throw new Error("This belongs inside a task.");
  return session;
}

/** The latest batch of agents, in the order they run. */
export function latestBatch(runs: readonly RunView[]): RunView[] {
  const callId = runs.at(-1)?.callId;
  return runs.filter((r) => r.callId === callId);
}

export interface Standing {
  label: string;
  tone: ChipTone;
}

/** Where the task stands. `working` and `finished` let a view use its own word, such as Designing. */
export function standing(task: Pick<TaskSession, "work" | "busy" | "open" | "asks">, words: { working?: string; finished?: string } = {}): Standing {
  const { status } = task.work.task ?? { status: null };
  if (task.asks.some((a) => a.request.kind === "approval")) return { label: "Waiting for approval", tone: "honey" };
  if (task.asks.length > 0) return { label: "Needs you", tone: "honey" };
  if (task.busy || task.open) return { label: words.working ?? (status === "planning" ? "Planning" : "Working"), tone: "sage" };
  if (status === "failed") return { label: "Failed", tone: "rose" };
  if (status === "stopped") return { label: "Stopped", tone: "linen" };
  return { label: words.finished ?? "Finished", tone: "sage" };
}

const AGENT_NAMES: Partial<Record<HatName, string>> = { developer: "Software engineer", document: "Documents", specialist: "Specialist", researcher: "Researcher" };

export const agentName = (hat: HatName) => AGENT_NAMES[hat] ?? "Clara";
