import { existsSync, statSync } from "node:fs";
import { delimiter, extname, isAbsolute, join, resolve } from "node:path";

/**
 * Finding and starting programs on Windows, where npm and many other tools are batch files and
 * Node refuses to start those directly.
 */

export interface Program {
  file: string;
  args: string[];
  /** The arguments are already one finished command line. */
  verbatim?: boolean;
}

/** cmd.exe gives these a meaning even inside quotes, or ends the quotes. */
const UNSAFE_IN_BATCH = /["%!^&|<>()\r\n]/;

const envValue = (env: NodeJS.ProcessEnv, name: string): string | undefined => env[Object.keys(env).find((k) => k.toLowerCase() === name.toLowerCase()) ?? name];

/**
 * The file Windows would run for `command`, looked up on PATH only. Windows itself looks in the
 * current folder first, which would let a file in a shared folder pose as git or npm.
 */
export function findOnWindows(command: string, cwd: string, env: NodeJS.ProcessEnv): string | null {
  const extensions = (envValue(env, "PATHEXT") || ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean);
  const known = extensions.some((e) => e.toLowerCase() === extname(command).toLowerCase());
  const names = known ? [command] : extensions.map((e) => command + e.toLowerCase());
  const dirs = isAbsolute(command) ? [""] : /[\\/]/.test(command) ? [cwd] : (envValue(env, "PATH") ?? "").split(delimiter).map((d) => d.replace(/^"|"$/g, "")).filter((d) => isAbsolute(d));
  for (const dir of dirs) {
    for (const name of names) {
      const path = dir ? resolve(dir, name) : name;
      if (existsSync(path) && statSync(path).isFile()) return path;
    }
  }
  return null;
}

/** How to start a program with these arguments on Windows. Throws when it can't be done safely. */
export function windowsProgram(argv: readonly string[], cwd: string, env: NodeJS.ProcessEnv, find: typeof findOnWindows = findOnWindows): Program {
  const [command = "", ...args] = argv;
  const file = find(command, cwd, env);
  if (!file) throw new Error(`${command} isn't installed on this computer, or isn't on its PATH.`);
  if (!/\.(cmd|bat)$/i.test(file)) return { file, args };
  const bad = [file, ...args].find((a) => UNSAFE_IN_BATCH.test(a) || a.endsWith("\\"));
  if (bad !== undefined) throw new Error(`Windows can't safely pass ${JSON.stringify(bad)} to ${command}. Leave out quotes and the characters % ! ^ & | < > ( ).`);
  const line = [file, ...args].map((a) => `"${a}"`).join(" ");
  return { file: systemProgram("cmd.exe", env), args: ["/d", "/s", "/c", `"${line}"`], verbatim: true };
}

/** A program that comes with Windows, by its full path. */
export const systemProgram = (path: string, env: NodeJS.ProcessEnv = process.env): string => join(envValue(env, "SystemRoot") || "C:\\Windows", "System32", path);

/** Runs a fixed or approved script as text, whatever quotes it holds, with readable output. */
export function powershellArgv(script: string, env: NodeJS.ProcessEnv = process.env): string[] {
  return [
    systemProgram(join("WindowsPowerShell", "v1.0", "powershell.exe"), env),
    "-NoProfile",
    "-NonInteractive",
    // For this process only: lets tools installed as local scripts run, npm among them.
    "-ExecutionPolicy",
    "RemoteSigned",
    "-Sta",
    "-OutputFormat",
    "Text",
    "-EncodedCommand",
    Buffer.from(script, "utf16le").toString("base64"),
  ];
}

/** A command line for PowerShell that prints UTF-8 and ends with the exit code of what it ran. */
export const powershellCommand = (command: string): string =>
  `$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
$OutputEncoding = [Console]::OutputEncoding
${command}
$claraOk = $?
if ($LASTEXITCODE) { exit $LASTEXITCODE }
if (-not $claraOk) { exit 1 }`;
