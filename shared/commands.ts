/**
 * What a shell command does, judged from its text. Pure and conservative. Shared by Clara's
 * approval policy and the bridge on the person's computer, so both refuse the same commands.
 */

export type CommandClass = "local" | "external" | "destructive";

/** Deleting a whole drive, the Windows or Users folder, or the home folder, with its contents. */
const WIPES_WINDOWS = new RegExp(
  String.raw`\b(remove-item|ri|rm|rmdir|rd|del|erase)\b(?=[^|;&]*\s(-r\w*|/s)\b)[^|;&]*[\s"']([a-z]:[\\/]?\*?|[\\/]\*?|[a-z]:[\\/](windows|users|program files)([\\/]\*?)?|(~|\$home|\$\{?env:(userprofile|systemdrive|systemroot)\}?|%(userprofile|systemdrive|systemroot)%)([\\/]\*?)?)["']?(\s|$|[;&|])`,
  "i",
);

const DESTRUCTIVE: RegExp[] = [
  /\brm\s+(-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r|--recursive\s+--force|--force\s+--recursive)[a-z]*\s+(\/|~|\$HOME|\/\*)(\s|$)/i,
  /\bmkfs(\.\w+)?\b/,
  /\bdd\b[^|;&]*\bof=\/dev\//,
  /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/,
  /\bgit\s+push\b[^|;&]*(--force\b|-f\b|--force-with-lease\b)[^|;&]*\b(main|master)\b/,
  /\bgit\s+push\b[^|;&]*\b(main|master)\b[^|;&]*(--force\b|-f\b)/,
  /\b(shutdown|reboot|halt|poweroff)\b/,
  /\bchmod\s+-R\s+777\s+\/(\s|$)/,
  /\bdiskutil\s+(\w+\s+)?(erase|partition|secureerase|zerodisk|randomdisk)\w*/i,
  // Windows: PowerShell and cmd.
  /\b(format-volume|clear-disk|initialize-disk|remove-partition|stop-computer|restart-computer|diskpart|bcdedit)\b/i,
  /(^|[;&|({]\s*|\s)format(\.com)?\s+[a-z]:/i,
  /\bvssadmin\b[^|;&]*\bdelete\b/i,
  /\bcipher\b[^|;&]*\s\/w\b/i,
  /\breg(\.exe)?\s+delete\s+"?(hklm|hkey_local_machine)\b/i,
  WIPES_WINDOWS,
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
  /\b(invoke-webrequest|invoke-restmethod|iwr|irm|curl|wget)\b[^|;&]*\s-(method\s+["']?(post|put|patch|delete)|body|infile|form)\b/i,
  /\bsend-mailmessage\b/i,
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
  if (args.some((a) => a.startsWith("/") || a.includes("..") || a.includes("=/") || a.includes(":"))) return false;
  if (READ_ONLY.has(program)) return true;
  if (program === "git") return text === "git status" || text === "git branch" || text === "git --version";
  return HAS_VERSION.has(program) && args.length === 1 && (args[0] === "--version" || args[0] === "-v" || args[0] === "-V");
}
