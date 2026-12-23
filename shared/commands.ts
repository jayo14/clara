/**
 * What a shell command does, judged from its text. Pure and conservative. Shared by Clara's
 * approval policy and the bridge on the person's computer, so both refuse the same commands.
 */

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

const READ_ONLY = new Set(["ls", "pwd", "wc", "du", "df", "uname", "whoami", "which"]);
const HAS_VERSION = new Set(["node", "npm", "pnpm", "yarn", "bun", "deno", "python", "python3", "pip", "pip3", "git", "docker", "go", "cargo", "rustc", "java", "ruby", "php", "ffmpeg", "brew"]);

/**
 * True only for a single plain command that can't change anything or show a file's contents:
 * no pipes, redirects, variables or globs, and no path outside the folder it starts in.
 */
export function isReadOnlyCommand(command: string): boolean {
  const text = command.trim();
  if (!/^[A-Za-z0-9 ._=,:@+/-]+$/.test(text)) return false;
  const [program = "", ...args] = text.split(/ +/);
  if (args.some((a) => a.startsWith("/") || a.includes("..") || a.includes("=/"))) return false;
  if (READ_ONLY.has(program)) return true;
  if (program === "git") return text === "git status" || text === "git branch" || text === "git --version";
  return HAS_VERSION.has(program) && args.length === 1 && (args[0] === "--version" || args[0] === "-v" || args[0] === "-V");
}
