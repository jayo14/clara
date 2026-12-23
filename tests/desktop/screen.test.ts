import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type FrontWindow, sameApp, ScreenControl } from "../../apps/bridge/src/screen/control";
import { screenDriver } from "../../apps/bridge/src/screen/drivers";
import type { ScreenOperation } from "../../shared/bridge/protocol";

/**
 * Uses a real app on a real desktop, so it takes over the mouse and keyboard and replaces the
 * clipboard. Only with CLARA_DESKTOP_TEST=1, as .github/workflows/checks.yml does on each system.
 */

const APP = ({ win32: "notepad", darwin: "TextEdit" } as Record<string, string>)[process.platform] ?? "mousepad";
const CLIPBOARD: [string, ...string[]] =
  process.platform === "win32"
    ? ["powershell.exe", "-NoProfile", "-Command", "[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-Clipboard -Raw"]
    : process.platform === "darwin"
      ? ["pbpaste"]
      : ["xclip", "-o", "-selection", "clipboard"];
const TEXT = "Clara was here (100%) {ok} + é ñ €\nLine two ^~";

type Seen = { app: string; image: string; width: number; height: number };

describe.runIf(process.env.CLARA_DESKTOP_TEST === "1")("a real desktop", { timeout: 180_000 }, () => {
  it("opens an app, types, uses the mouse and steps back for the person", async () => {
    const driver = screenDriver();
    const control = new ScreenControl(driver, { log: (line) => console.log(line) });
    const grants = { roots: [], screen: { apps: [APP] } };
    const run = async (op: ScreenOperation) => {
      const from = Date.now();
      const result = await control.run(grants, op);
      console.log(op.op, "input" in op ? op.input.type : "", `${Date.now() - from} ms`, result.ok ? "ok" : `${result.code}: ${result.error}`);
      return result;
    };
    const session = "desktop-test";
    const act = (input: Extract<ScreenOperation, { op: "screen.act" }>["input"]) => run({ op: "screen.act", session, input });
    const done = async (input: Parameters<typeof act>[0]) => {
      const result = await act(input);
      expect(result).toMatchObject({ ok: true });
      return result.ok ? (result.data as Seen) : (undefined as never);
    };

    expect(await run({ op: "screen.look", session })).toMatchObject({ ok: false, code: "no_control" });
    expect(await run({ op: "screen.start", session, apps: [APP], goal: "Test", minutes: 5 })).toMatchObject({ ok: true });
    const opened = await run({ op: "screen.open", session, app: APP });
    expect(opened).toMatchObject({ ok: true });
    // TextEdit starts with a file picker or nothing; the others with an empty page.
    if (process.platform === "darwin") await done({ type: "key", key: "mod+n" });
    if (process.platform === "darwin") execFileSync("pbcopy", { input: "the person's own" });
    await done({ type: "type", text: TEXT });
    // On a Mac typing goes through the clipboard, and what was there comes back.
    if (process.platform === "darwin") expect(execFileSync("pbpaste", { encoding: "utf8" })).toBe("the person's own");
    await done({ type: "key", key: "mod+a" });
    const seen = await done({ type: "key", key: "mod+c" });
    mkdirSync("desktop-shots", { recursive: true });
    writeFileSync(`desktop-shots/${process.platform}.jpg`, Buffer.from(seen.image, "base64"));
    expect(Math.max(seen.width, seen.height)).toBeLessThanOrEqual(1280);
    const [tool, ...args] = CLIPBOARD;
    const copied = execFileSync(tool, args, { encoding: "utf8" }).replace(/\r\n/g, "\n").trimEnd();
    expect(copied).toBe(TEXT);

    if (process.platform === "darwin") console.log(execFileSync("osascript", ["-l", "JavaScript", "tests/desktop/mac-top.jxa"], { encoding: "utf8" }));
    const middle = { x: Math.round(seen.width / 2), y: Math.round(seen.height / 2) };
    await done({ type: "click", ...middle, button: "left", count: 2 });
    await done({ type: "scroll", ...middle, direction: "down", amount: 2 });
    await done({ type: "drag", ...middle, toX: middle.x + 40, toY: middle.y + 10 });

    expect((await driver.windows()).some((w) => sameApp(w.app, APP))).toBe(true);
    const front = (await driver.front()) as FrontWindow;
    // The person takes the mouse.
    await driver.input({ type: "scroll", x: front.x + 60, y: front.y + 120, direction: "up", amount: 1 });
    expect(await act({ type: "key", key: "mod+a" })).toMatchObject({ ok: false, code: "person_active" });
    expect(await run({ op: "screen.stop", session })).toMatchObject({ ok: true });
    expect(await run({ op: "screen.look", session })).toMatchObject({ ok: false, code: "no_control" });
  });
});
