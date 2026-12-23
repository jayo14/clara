import { connectorOfTool, connectorToolTier } from "../../shared/connectors/catalog";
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
  local_git: "write",
};

/** Tools Clara doesn't know are treated as external until they declare their own approval. */
export function toolTier(toolName: string, toolInput?: unknown): Tier {
  if (toolName === "local_git") return localGitTier(toolInput);
  if (toolName === "computer") return computerTier(toolInput);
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

export type CommandClass = "local" | "external" | "destructive";

const DESTRUCTIVE: RegExp[] = [
  /\brm\s+(-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r|--recursive\s+--force|--force\s+--recursive)[a-z]*\s+(\/|~|\$HOME|\/\*)(\s|$)/i,
  /\bmkfs(\.\w+)?\b/,
  /\bdd\b[^|;&]*\bof=\/dev\//,
  /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/,
  /\bgit\s+push\b[^|;&]*(--force\b|-f\b|--force-with-lease\b)[^|;&]*\b(main|master)\b/,
  /\bgit\s+push\b[^|;&]*\b(main|master)\b[^|;&]*(--force\b|-f\b)/,
  /\b(shutdown|reboot|halt|poweroff)\b/,
  /\bchmod\s+-R\s+777\s+\/(\s|$)/,
];

const EXTERNAL: RegExp[] = [
  /\bgit\s+push\b/,
  /\bgh\s+(pr|issue|release|repo|gist|secret|workflow)\s+(create|merge|close|delete|edit|comment|review|run|set|fork)\b/,
  /\bgh\s+api\b[^|;&]*(-X|--method)\s*(POST|PUT|PATCH|DELETE)\b/i,
  /\b(npm|pnpm|yarn|bun)\s+(publish|npm\s+publish)\b/,
  /\b(curl|wget|http)\b[^|;&]*(\s-X\s*(POST|PUT|PATCH|DELETE)|\s--request\s+(POST|PUT|PATCH|DELETE)|\s(-d|--data[\w-]*|-F|--form|--upload-file|-T)\s)/i,
  /\b(vercel|eve)\s+deploy\b/,
  /\bvercel\b[^|;&]*--prod\b/,
  /\b(ssh|scp|sftp)\s/,
  /\brsync\b[^|;&]*\s\S+@?\S*:\S*/,
  /\b(sendmail|mail|mutt)\s/,
  /\b(docker|podman)\s+push\b/,
  /\b(terraform|tofu)\s+(apply|destroy)\b/,
  /\bkubectl\s+(apply|delete|scale|rollout)\b/,
  /\baws\s+\S+\s+(delete|put|create|terminate|rm)\b/,
];

export function classifyCommand(command: string): CommandClass {
  if (DESTRUCTIVE.some((re) => re.test(command))) return "destructive";
  if (EXTERNAL.some((re) => re.test(command))) return "external";
  return "local";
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
  // Tools Clara declares as external (push, pull requests) always ask the user first.
  if (TOOL_TIERS[toolName] === "external") return "user-approval";
  if (toolName === "local_git" && localGitTier(toolInput) === "external") return "user-approval";
  if (toolName === "computer" && computerTier(toolInput) === "external") return "user-approval";
  // Connector tools: reads and drafts run; sending, posting, creating, changing, sharing and
  // anything unrecognised wait for the user, whichever agent or code path makes the call.
  if (connectorOfTool(toolName) && connectorToolTier(toolName) === "external") return "user-approval";
  return undefined;
}
