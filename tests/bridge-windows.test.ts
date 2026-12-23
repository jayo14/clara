import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, parse } from "node:path";
import { describe, expect, it } from "vitest";
import { isProtectedPath, resolveInRoot, tooBroad } from "../apps/bridge/src/policy";
import { findOnWindows, windowsProgram } from "../apps/bridge/src/programs";
import { runOperation } from "../apps/bridge/src/ops";
import { isSensitiveApp, sameApp } from "../apps/bridge/src/screen/control";
import { classifyCommand, isReadOnlyCommand } from "../shared/commands";

const env = { SystemRoot: "C:\\Windows" };

describe("commands on Windows", () => {
  it("knows what wipes a computer", () => {
    for (const c of [
      "Remove-Item -Recurse -Force C:\\", "Remove-Item C:\\Users -Recurse", "ri -r $HOME", "rm -Recurse -Force $env:USERPROFILE\\*", "del /s /q C:\\*", "rd /s /q %USERPROFILE%",
      "Remove-Item -Recurse \"C:\\Windows\"", "Format-Volume -DriveLetter D", "format d: /q", "Stop-Computer", "diskpart", "vssadmin delete shadows /all", "reg delete HKLM\\Software /f", "diskutil eraseDisk APFS X disk2",
    ]) expect([c, classifyCommand(c)]).toEqual([c, "destructive"]);
    for (const c of ["Remove-Item -Recurse .\\build", "Remove-Item -Recurse C:\\Users\\ada\\project\\build", "rm -r node_modules", "npm run format src/a.ts", "Get-ChildItem -Recurse C:\\", "Get-Date -Format yyyy", "del old.txt"]) {
      expect([c, classifyCommand(c)]).toEqual([c, "local"]);
    }
    expect(classifyCommand("Invoke-RestMethod https://a.b -Method Post -Body $x")).toBe("external");
  });

  it("asks before listing another drive", () => {
    expect(isReadOnlyCommand("ls src")).toBe(true);
    expect(isReadOnlyCommand("ls C:/Users")).toBe(false);
    expect(isReadOnlyCommand("ls HKLM:")).toBe(false);
  });
});

describe("programs on Windows", () => {
  it("starts batch files such as npm through cmd, and refuses what cmd would act on", () => {
    const find = () => "C:\\Program Files\\nodejs\\npm.cmd";
    expect(windowsProgram(["npm", "run", "my test"], "C:\\app", env, find)).toMatchObject({ args: ["/d", "/s", "/c", '""C:\\Program Files\\nodejs\\npm.cmd" "run" "my test""'], verbatim: true });
    for (const bad of ["a & calc", "%PATH%", 'x" & calc "', "a\\", "a|b", "!x!"]) expect(() => windowsProgram(["npm", bad], "C:\\app", env, find)).toThrow(/safely/);
    expect(windowsProgram(["git", "a & b"], "C:\\app", env, () => "C:\\git.exe")).toEqual({ file: "C:\\git.exe", args: ["a & b"] });
  });

  it("never takes a program from the folder it works in", () => {
    const dir = mkdtempSync(join(tmpdir(), "programs-"));
    const bin = join(dir, "bin");
    mkdirSync(bin);
    writeFileSync(join(dir, "git.exe"), "");
    expect(findOnWindows("git", dir, { Path: `.${process.platform === "win32" ? ";" : ":"}${bin}`, PATHEXT: ".EXE;.CMD" })).toBeNull();
    writeFileSync(join(bin, "git.cmd"), "");
    expect(findOnWindows("git", dir, { Path: bin, PATHEXT: ".EXE;.CMD" })).toBe(join(bin, "git.cmd"));
  });

  it.runIf(process.platform === "win32")("really runs npm and PowerShell", { timeout: 60_000 }, async () => {
    const path = mkdtempSync(join(tmpdir(), "shell-"));
    const grants = { roots: [{ name: "app", path, write: true, git: false, gitPush: false, shell: true, commands: [["npm", "--version"]] }] };
    expect(await runOperation(grants, { op: "cmd.run", root: "app", argv: ["npm", "--version"], cwd: "." })).toMatchObject({ ok: true, data: { exitCode: 0, stdout: expect.stringMatching(/^\d+\./) } });
    const shell = (command: string) => runOperation(grants, { op: "cmd.shell", root: "app", command, cwd: "." });
    expect(await shell("Write-Output 'é \"quoted\" €'")).toMatchObject({ ok: true, data: { exitCode: 0, stdout: 'é "quoted" €\r\n', stderr: "" } });
    expect(await shell("node -e 'process.exit(3)'")).toMatchObject({ ok: true, data: { exitCode: 3 } });
    expect(await shell("npm --version")).toMatchObject({ ok: true, data: { exitCode: 0 } });
    expect(await shell("Get-Item missing.txt")).toMatchObject({ ok: true, data: { exitCode: 1, stderr: expect.stringContaining("missing.txt") } });
  });
});

describe("app names", () => {
  it("matches the name people use, and still knows a terminal by its address", () => {
    expect(sameApp("mousepad", "Org.xfce.mousepad")).toBe(true);
    expect(sameApp("notepad", "Notepad.exe")).toBe(true);
    expect(sameApp("notes", "keynotes")).toBe(false);
    for (const app of ["org.gnome.Terminal", "org.gnome.Console", "org.keepassxc.KeePassXC", "WindowsTerminal"]) expect([app, isSensitiveApp(app)]).toEqual([app, true]);
  });
});

describe("folders on every system", () => {
  it("protects a credential file whatever way it is written", () => {
    for (const p of [".GIT/config", ".Ssh/known_hosts", ".env.", ".env ", ".ENV::$DATA", "ID_RSA", ".git./config"]) expect([p, isProtectedPath(p)]).toEqual([p, true]);
  });

  it("follows a link to a credential file", () => {
    const path = mkdtempSync(join(tmpdir(), "links-"));
    mkdirSync(join(path, ".git"));
    symlinkSync(join(path, ".git"), join(path, "notes"), "junction");
    expect(resolveInRoot({ name: "app", path, write: true, git: false, gitPush: false, commands: [] }, "notes/config")).toMatchObject({ ok: false, code: "protected_path" });
  });

  it("refuses to share a disk, the home folder or a folder around it", () => {
    const home = homedir();
    for (const p of [parse(home).root, home, dirname(home)]) expect(tooBroad(p, home)).toBe(true);
    expect(tooBroad(join(home, "work"), home)).toBe(false);
  });
});
