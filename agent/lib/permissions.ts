import { classifyCommand, isReadOnlyCommand } from "../../shared/commands";
import { connectorOfTool, connectorToolTier } from "../../shared/connectors/catalog";

export { classifyCommand, type CommandClass } from "../../shared/commands";

/**
 * Permission tiers (PRODUCT_SPEC §5). Pure and conservative: when a shell command
 * looks like it reaches outside the sandbox, it needs a person's approval.
 */

export type Tier = "read" | "write" | "execute" | "external";

const TOOL_TIERS: Record<string, Tier> = {
  read_file: "read",
  glob: "read",
  grep: "read",
  web_search: "read",
  search_web: "read",
  web_fetch: "read",
  write_file: "write",
  edit_file: "write",
  bash: "execute",
  delegate: "execute",
  wide_run: "execute",
  plan_update: "write",
  // The task's own design canvas, inside Clara.
  canvas: "write",
  // Codebase workspace: cloning and reading CI run without asking; anything that changes
  // GitHub (push, pull request) is external and needs the user's approval.
  repo_clone: "write",
  repo_checks: "read",
  repo_push: "external",
  repo_open_pr: "external",
  repo_comment: "external",
  // Artifacts are stored privately for the user; nothing leaves Clara.
  publish_artifact: "write",
  capabilities: "read",
  // The user's own Clara schedule. Work it starts later goes through these same approvals.
  schedule: "write",
  // Reaches only the person themselves: their Inbox, and their phone if they set that up.
  notify: "write",
  // Long-term memory: the user's own store, bound to them by eve's memory scope (ADR 0010).
  memory__remember: "write",
  memory__forget: "write",
  memory__search: "read",
  // Clara's browser (ADR 0013). A committing action carries final: true and always asks; the tool
  // refuses one that doesn't say so.
  computer: "read",
  // Local bridge (ADR 0011): the device enforces the person's grants; these tiers drive approvals
  // and autonomy on top. local_git is tiered per action below.
  local_devices: "read",
  local_files: "read",
  local_write: "write",
  local_run: "execute",
  // The next two are tiered per call: anything but a plain look asks first.
  local_shell: "execute",
  local_screen: "read",
  local_git: "write",
};

/** Tools Clara doesn't know are treated as external until they declare their own approval. */
export function toolTier(toolName: string, toolInput?: unknown): Tier {
  if (toolName === "local_git") return localGitTier(toolInput);
  if (toolName === "computer") return computerTier(toolInput);
  if (toolName === "local_shell") return localShellTier(toolInput);
  if (toolName === "local_screen") return localScreenTier(toolInput);
  return TOOL_TIERS[toolName] ?? "external";
}

/** Looking is reading; clicking and typing change a page; a final action reaches other people. */
export function computerTier(toolInput: unknown): Tier {
  const input = toolInput && typeof toolInput === "object" ? (toolInput as { action?: unknown; final?: unknown }) : {};
  if (input.final === true) return "external";
  return input.action === "click" || input.action === "fill" || input.action === "select" || input.action === "press" ? "write" : "read";
}

/** status, diff and log read; branch and commit write; push leaves the computer. */
export function localGitTier(toolInput: unknown): Tier {
  const action = toolInput && typeof toolInput === "object" && "action" in toolInput ? (toolInput as { action: unknown }).action : undefined;
  if (action === "status" || action === "diff" || action === "log") return "read";
  if (action === "branch" || action === "commit") return "write";
  // push, or input still streaming: treat as the most sensitive case.
  return "external";
}

/** A shell reaches everything the person's account can, so only plain looking runs without them. */
export function localShellTier(toolInput: unknown): Tier {
  const command = commandOf(toolInput);
  return command !== undefined && isReadOnlyCommand(command) ? "read" : "external";
}

const SCREEN_LOOKS = new Set(["apps", "look", "stop"]);
const SCREEN_ACTS = new Set(["open", "click", "double_click", "right_click", "drag", "type", "key", "scroll"]);

/** Taking control asks every time, and so does a step that commits something (ADR 0017). */
export function localScreenTier(toolInput: unknown): Tier {
  const input = toolInput && typeof toolInput === "object" ? (toolInput as { action?: unknown; final?: unknown }) : {};
  if (input.final === true) return "external";
  if (SCREEN_LOOKS.has(String(input.action))) return "read";
  // start, or input still streaming: treat as the most sensitive case.
  return SCREEN_ACTS.has(String(input.action)) ? "write" : "external";
}

export type PermissionDecision =
  | { type: "denied"; reason: string }
  | "user-approval"
  | undefined;

function commandOf(input: unknown): string | undefined {
  if (input && typeof input === "object" && "command" in input) {
    const command = (input as { command: unknown }).command;
    return typeof command === "string" ? command : undefined;
  }
  return undefined;
}

/**
 * The root approval policy's rule set. `undefined` leaves the decision to the tool.
 * eve keeps the stricter of this and each tool's own policy, and applies it to
 * local subagent sessions too.
 */
export function decidePermission(toolName: string, toolInput: unknown): PermissionDecision {
  if (toolName === "bash") {
    const command = commandOf(toolInput);
    if (command === undefined) return undefined; // input still streaming or malformed; eve validates it
    const kind = classifyCommand(command);
    if (kind === "destructive") {
      return { type: "denied", reason: "Clara never runs destructive system commands. Find a safer approach." };
    }
    if (kind === "external") return "user-approval";
    return undefined;
  }
  if (toolName === "local_shell") {
    const command = commandOf(toolInput);
    if (command !== undefined && classifyCommand(command) === "destructive") {
      return { type: "denied", reason: "Clara never runs destructive system commands. Find a safer approach." };
    }
    return localShellTier(toolInput) === "external" ? "user-approval" : undefined;
  }
  if (toolName === "local_screen" && localScreenTier(toolInput) === "external") return "user-approval";
  // Tools Clara declares as external (push, pull requests) always ask the user first.
  if (TOOL_TIERS[toolName] === "external") return "user-approval";
  if (toolName === "local_git" && localGitTier(toolInput) === "external") return "user-approval";
  if (toolName === "computer" && computerTier(toolInput) === "external") return "user-approval";
  // Connector tools: reads and drafts run; sending, posting, creating, changing, sharing and
  // anything unrecognised wait for the user, whichever agent or code path makes the call.
  if (connectorOfTool(toolName) && connectorToolTier(toolName) === "external") return "user-approval";
  return undefined;
}
