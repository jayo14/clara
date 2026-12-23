import type { TaskStatus } from "../../shared/tasks";

/** Bookkeeping calls: a turn that has only made these is still planning. */
const PLANNING = new Set(["plan_update", "capabilities", "eve__skill", "eve__search", "memory__search"]);

export const startsWork = (toolName: string): boolean => toolName !== "" && !PLANNING.has(toolName);

export function settledStatus(outcome: string): TaskStatus {
  if (outcome === "completed") return "completed";
  return outcome === "cancelled" ? "stopped" : "failed";
}

interface Asked {
  request: { kind: string; prompt: string; title?: string };
  call?: { name: string; input?: unknown };
  origin?: { call?: { name: string; input?: unknown } };
}

const field = (input: unknown, key: string): string | undefined => {
  const value = input && typeof input === "object" ? (input as Record<string, unknown>)[key] : undefined;
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
};

/** A short line on what the person has to decide, for the home page and the task list. */
export function waitingLabel(asked: Asked): string {
  const call = asked.call ?? asked.origin?.call;
  const input = call?.input;
  const line = (() => {
    if (asked.request.kind !== "approval") return asked.request.title ?? asked.request.prompt;
    switch (call?.name) {
      case "repo_push":
        return `Push to ${field(input, "repo") ?? "GitHub"}`;
      case "repo_open_pr":
        return field(input, "title") ?? "Open a pull request";
      case "repo_comment":
        return `Comment on ${field(input, "repo") ?? "GitHub"}`;
      case "bash":
      case "local_shell":
        return field(input, "command") ?? asked.request.prompt;
      case "delegate":
      case "wide_run":
        return "Start the run";
      case "local_screen":
        return field(input, "description") ?? (field(input, "goal") ? `Control your computer: ${field(input, "goal")}` : asked.request.prompt);
      case "computer":
        return field(input, "description") ?? asked.request.prompt;
      default:
        return asked.request.prompt;
    }
  })();
  const flat = line.replace(/\s+/g, " ").trim();
  return flat.length > 120 ? `${flat.slice(0, 117)}…` : flat;
}
