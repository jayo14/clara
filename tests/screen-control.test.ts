import { beforeEach, describe, expect, it } from "vitest";
import { applyAutonomy } from "../agent/lib/autonomy";
import { LocalScreenInput, screenOperation } from "../agent/lib/local-screen";
import { decidePermission, localScreenTier, localShellTier } from "../agent/lib/permissions";
import type { Grants } from "../apps/bridge/src/grants";
import { type FrontWindow, isSensitiveApp, sameApp, ScreenControl, type ScreenDriver, toScreen } from "../apps/bridge/src/screen/control";
import { linuxKey, windowClass, windowPlace } from "../apps/bridge/src/screen/linux";
import { macKey } from "../apps/bridge/src/screen/mac";
import { sendKeysCombo, sendKeysText } from "../apps/bridge/src/screen/windows";
import type { ScreenInput, ScreenOperation } from "../shared/bridge/protocol";
import { isReadOnlyCommand } from "../shared/commands";

const notes: FrontWindow = { id: "1", app: "Notes", title: "Shopping", x: 100, y: 50, width: 2000, height: 1000 };
const bank: FrontWindow = { id: "2", app: "Bank", title: "Balance", x: 0, y: 0, width: 800, height: 600 };

describe("ScreenControl", () => {
  let front: FrontWindow;
  let pointer: { x: number; y: number };
  let covered: boolean;
  let afterInput: () => void;
  let done: ScreenInput[];
  let time: number;
  let grants: Grants;
  let control: ScreenControl;
  const run = (op: ScreenOperation) => control.run(grants, op);
  const start = (minutes = 15) => run({ op: "screen.start", session: "a", goal: "Write a list", apps: ["Notes"], minutes });
  const act = (input: ScreenInput) => run({ op: "screen.act", session: "a", input });
  const look = () => run({ op: "screen.look", session: "a" });
  const type: ScreenInput = { type: "type", text: "milk" };
  const click = (x: number, y: number): ScreenInput => ({ type: "click", x, y, button: "left", count: 1 });

  beforeEach(() => {
    front = notes;
    pointer = { x: 5, y: 5 };
    covered = false;
    afterInput = () => undefined;
    done = [];
    time = 0;
    grants = { roots: [], screen: { apps: ["Notes", "Mail"] } };
    const driver: ScreenDriver = {
      windows: async () => [notes, bank].map(({ app, title }) => ({ app, title })),
      front: async () => front,
      capture: async (w) => ({ image: "aW1n", width: w.width / 2, height: w.height / 2 }),
      pointer: async () => pointer,
      owns: async () => !covered,
      open: async (app) => void (front = app === "Notes" ? notes : bank),
      input: async (i) => {
        done.push(i);
        if ("x" in i) pointer = { x: i.x, y: i.y };
        afterInput();
      },
    };
    control = new ScreenControl(driver, { now: () => time, sleep: async (ms) => void (time += ms) });
  });

  it("is off until the person allows an app, and lists only allowed apps", async () => {
    expect(await run({ op: "screen.apps" })).toEqual({ ok: true, data: { allowed: ["Notes", "Mail"], open: [{ app: "Notes", title: "Shopping" }] } });
    grants = { roots: [] };
    expect(await run({ op: "screen.apps" })).toMatchObject({ ok: false, code: "not_granted" });
  });

  it("needs control before it looks or acts, and only for allowed apps", async () => {
    expect(await look()).toMatchObject({ code: "no_control" });
    expect(await run({ op: "screen.start", session: "a", goal: "Peek", apps: ["Notes", "Bank"], minutes: 5 })).toMatchObject({ code: "not_granted" });
    await start();
    expect(await look()).toMatchObject({ ok: true, data: { app: "Notes", width: 1000 } });
    expect(await run({ op: "screen.look", session: "b" })).toMatchObject({ code: "no_control" });
    expect(await run({ op: "screen.start", session: "b", goal: "Barge in", apps: ["Notes"], minutes: 5 })).toMatchObject({ code: "conflict" });
  });

  it("clicks where the picture showed, in screen coordinates", async () => {
    await start();
    expect(await act(click(10, 10))).toMatchObject({ code: "conflict" });
    await look();
    expect(await act(click(10, 20))).toMatchObject({ ok: true, data: { image: "aW1n" } });
    expect(done).toEqual([click(120, 90)]);
    expect(await act(click(1500, 10))).toMatchObject({ code: "invalid" });
  });

  it("never touches or shows another app's window", async () => {
    await start();
    await look();
    front = bank;
    const blocked = await act(type);
    expect(blocked).toMatchObject({ ok: false, code: "not_granted" });
    expect(JSON.stringify(blocked)).not.toMatch(/Bank|Balance/);
    expect(await look()).toMatchObject({ code: "not_granted" });
    front = notes;
    await look();
    covered = true;
    expect(await act(click(10, 10))).toMatchObject({ code: "not_granted" });
    expect(done).toEqual([]);
  });

  it("steps back when the person moves the mouse or the window", async () => {
    await start();
    await look();
    pointer = { x: 400, y: 400 };
    expect(await act(type)).toMatchObject({ code: "person_active" });
    expect(await act(type)).toMatchObject({ code: "conflict" });
    await look();
    front = { ...notes, x: 300 };
    expect(await act(type)).toMatchObject({ code: "conflict" });
    expect(done).toEqual([]);
  });

  it("ends on time, on stop, and as soon as an app is taken back", async () => {
    await start(1);
    await look();
    time += 60_000;
    expect(await act(type)).toMatchObject({ code: "no_control" });
    await start();
    grants = { roots: [], screen: { apps: ["Mail"] } };
    expect(await look()).toMatchObject({ code: "not_granted" });
    grants = { roots: [], screen: { apps: ["Notes"] } };
    await run({ op: "screen.stop", session: "a" });
    expect(await look()).toMatchObject({ code: "no_control" });
  });

  it("says a step happened when only the picture after it is missing", async () => {
    await start();
    await look();
    afterInput = () => void (front = bank);
    expect(await act(type)).toMatchObject({ ok: true, data: { done: true } });
    expect(done).toHaveLength(1);
  });
});

describe("app names and keys", () => {
  it("matches names loosely and spots risky apps", () => {
    expect(sameApp("Notes.app", "notes")).toBe(true);
    expect(sameApp("Notes", "Keynotes")).toBe(false);
    for (const app of ["Terminal", "iTerm2", "XTerm", "gnome-terminal", "WindowsTerminal", "powershell.exe", "1Password", "KeePassXC", "System Settings", "Keychain Access"]) expect(isSensitiveApp(app), app).toBe(true);
    for (const app of ["Notes", "Google Chrome", "Mail", "Excel"]) expect(isSensitiveApp(app), app).toBe(false);
  });
  it("translates keys for each system", () => {
    expect(linuxKey("mod+shift+enter")).toBe("ctrl+shift+Return");
    expect(macKey("mod+s")).toEqual({ char: "s", using: ["command down"] });
    expect(macKey("enter")).toEqual({ code: 36, using: [] });
    expect(sendKeysCombo("mod+shift+f5")).toBe("^+{F5}");
    expect(sendKeysText("a+b {c}\n")).toBe("a{+}b {{}c{}}{ENTER}");
  });
  it("reads X11 window details", () => {
    expect(windowClass('WM_CLASS(STRING) = "demo", "Demonotes"\n')).toBe("Demonotes");
    expect(windowClass("WM_CLASS:  not found.")).toBe("");
    expect(windowPlace("  Absolute upper-left X:  -3\n  Absolute upper-left Y:  60\n  Width: 900\n  Height: 600\n")).toEqual({ x: -3, y: 60, width: 900, height: 600 });
  });
  it("keeps points inside the window", () => {
    expect(toScreen({ type: "drag", x: 0, y: 0, toX: 999, toY: 499 }, { window: notes, scale: 0.5 })).toMatchObject({ x: 100, y: 50, toX: 2098, toY: 1048 });
    expect(toScreen({ type: "drag", x: 0, y: 0, toX: 1000, toY: 10 }, { window: notes, scale: 0.5 })).toBeNull();
  });
});

describe("local_screen input and approvals", () => {
  const plan = (input: Record<string, unknown>) => screenOperation(LocalScreenInput.parse({ step: "Doing a step", ...input }), "s");
  it("builds operations and says what is missing", () => {
    expect(plan({ action: "click", x: 1, y: 2 })).toMatchObject({ ok: true, operation: { op: "screen.act", session: "s", input: { type: "click", count: 1 } } });
    expect(plan({ action: "click", x: 1 })).toMatchObject({ ok: false });
    expect(plan({ action: "start", apps: ["Notes"] })).toMatchObject({ ok: false });
    expect(LocalScreenInput.safeParse({ action: "key", step: "Press it", key: "mod+two words" }).success).toBe(false);
  });
  it("holds back a step that commits something until it is marked final", () => {
    expect(plan({ action: "click", x: 1, y: 2, step: "Clicking Send" })).toMatchObject({ ok: false });
    expect(plan({ action: "click", x: 1, y: 2, step: "Clicking Send", final: true, description: "Send the invoice to Ada" })).toMatchObject({ ok: true });
  });
  it("always asks before control and final steps", () => {
    expect(decidePermission("local_screen", { action: "start" })).toBe("user-approval");
    expect(decidePermission("local_screen", {})).toBe("user-approval");
    expect(decidePermission("local_screen", { action: "click", final: true })).toBe("user-approval");
    expect(decidePermission("local_screen", { action: "click" })).toBeUndefined();
    expect(localScreenTier({ action: "look" })).toBe("read");
    expect(applyAutonomy(undefined, "local_screen", "supervised", { action: "click" })).toBe("user-approval");
  });
});

// These only judge text; nothing here runs a command.
describe("local_shell approvals", () => {
  it.each(["ls -la src", "git status", "node --version", "du -sh ."])("runs a plain look: %s", (command) => {
    expect(isReadOnlyCommand(command)).toBe(true);
    expect(decidePermission("local_shell", { command })).toBeUndefined();
  });
  it.each(["ls; touch x", "ls /etc", "ls ../..", "cat .env", "ls $(id)", "ls > out", "git status --porcelain -x", "ls ~", "ls *", "node -e 1", "./ls", "ls\ntouch x", ""])("asks first: %s", (command) => {
    expect(localShellTier({ command })).toBe("external");
    expect(decidePermission("local_shell", { command })).toBe("user-approval");
  });
  it("refuses destructive commands outright", () => {
    expect(decidePermission("local_shell", { command: "mkfs.ext4 disk" })).toMatchObject({ type: "denied" });
    expect(decidePermission("local_shell", {})).toBe("user-approval");
  });
});
