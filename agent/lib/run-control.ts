import { z } from "zod";

/**
 * What a person can do to a running `delegate` call from the web client: pause it, let it go on, stop
 * it, or send a note to one of its agents. Import-light, so the workflow body can use it.
 */

export const RunSignalSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("resume") }),
  z.object({ type: z.literal("stop") }),
  z.object({ type: z.literal("note"), assignmentId: z.string().min(1).max(40), text: z.string().trim().min(1).max(4000) }),
]);
export type RunSignal = z.infer<typeof RunSignalSchema>;

/** The hook token a running `delegate` call listens on. */
export const runHookToken = (sessionId: string, callId: string) => `clara-run:${sessionId}:${callId}`;

export interface RunState {
  paused: boolean;
  stopped: boolean;
}

export function applySignal(state: RunState, signal: RunSignal): RunState {
  switch (signal.type) {
    case "pause":
      return { ...state, paused: true };
    case "resume":
      return { ...state, paused: false };
    case "stop":
      return { paused: false, stopped: true };
    case "note":
      return state;
  }
}

/** The person's note, as the agent receives it in the middle of its work. */
export function renderNote(text: string): string {
  return `The user is watching your work and sent this note. Take it into account and keep going within your assignment and limits:\n\n${text}`;
}
