import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";

/** Runs a system tool without a shell and returns its output. `input` goes to its standard input. */
export function exec(file: string, args: readonly string[], options: { input?: string; timeoutMs?: number; missing?: string } = {}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = execFile(file, [...args], { encoding: "buffer", timeout: options.timeoutMs ?? 20_000, maxBuffer: 50_000_000, env: { ...process.env, LC_ALL: "C.UTF-8" } }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout);
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return reject(new Error(options.missing ?? `${file} isn't installed on this computer.`));
      reject(new Error(stderr.toString("utf8").trim().slice(0, 500) || `${file} failed.`));
    });
    // A tool that ends before reading its input isn't an error of its own.
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(options.input ?? "");
  });
}

/** Starts a program and leaves it running when the bridge stops. */
export function launch(file: string, args: readonly string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, [...args], { detached: true, stdio: "ignore" });
    child.once("error", (e: NodeJS.ErrnoException) => reject(new Error(e.code === "ENOENT" ? `Couldn't find an app called ${file}.` : e.message)));
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

export function onPath(program: string): boolean {
  if (/[\\/]/.test(program)) return false;
  return (process.env.PATH ?? "").split(delimiter).some((dir) => dir !== "" && existsSync(join(dir, program)));
}
