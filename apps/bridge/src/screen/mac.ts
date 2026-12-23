import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ScreenInput } from "../../../../shared/bridge/protocol";
import { type FrontWindow, jpegSize, type ScreenDriver } from "./control";
import { exec } from "./exec";

/**
 * macOS, with the tools it ships: screencapture for pictures and JavaScript for Automation for
 * windows and input. macOS itself asks the person for Screen Recording and Accessibility access.
 */

const KEY_CODES: Record<string, number> = {
  enter: 36, tab: 48, space: 49, backspace: 51, escape: 53, delete: 117, home: 115, end: 119, pageup: 116, pagedown: 121,
  left: 123, right: 124, down: 125, up: 126,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111,
};
const MODIFIERS: Record<string, string> = { mod: "command down", ctrl: "control down", alt: "option down", shift: "shift down" };

/** A key press for System Events: a key code or a character, with its modifiers. */
export function macKey(combo: string): { code?: number; char?: string; using: string[] } {
  const parts = combo.split("+");
  const key = parts.pop()!;
  const using = parts.map((m) => MODIFIERS[m]!);
  return key in KEY_CODES ? { code: KEY_CODES[key], using } : { char: key, using };
}

const FRONT = `function run() {
  const p = Application('System Events').processes.whose({ frontmost: true })[0];
  if (p.windows.length === 0) return 'null';
  const w = p.windows[0], at = w.position(), size = w.size();
  return JSON.stringify({ id: p.unixId() + ':' + w.name(), app: p.displayedName(), title: w.name() || '', x: at[0], y: at[1], width: size[0], height: size[1] });
}`;

const WINDOWS = `function run() {
  const found = [];
  Application('System Events').processes.whose({ visible: true })().forEach((p) => {
    const names = p.windows.name();
    (names.length ? names : ['']).forEach((title) => found.push({ app: p.displayedName(), title: title || '' }));
  });
  return JSON.stringify(found);
}`;

/** Without this access macOS hands over the desktop picture instead of the window, with no error. */
const MAY_CAPTURE = `ObjC.import('CoreGraphics');
ObjC.bindFunction('CGPreflightScreenCaptureAccess', ['bool', []]);
ObjC.bindFunction('CGRequestScreenCaptureAccess', ['bool', []]);
function run() { return String($.CGPreflightScreenCaptureAccess() || $.CGRequestScreenCaptureAccess()); }`;

const POINTER = `ObjC.import('CoreGraphics');
function run() { const p = $.CGEventGetLocation($.CGEventCreate(null)); return JSON.stringify({ x: Math.round(p.x), y: Math.round(p.y) }); }`;

/** The app whose window is on top at a point. Panels above the menu bar's layer don't take clicks. */
const TOP = `ObjC.import('CoreGraphics');
function run(argv) {
  const x = Number(argv[0]), y = Number(argv[1]);
  const all = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(17, 0)));
  const hit = all.find((w) => { const b = w.kCGWindowBounds; return w.kCGWindowAlpha > 0 && w.kCGWindowLayer < 1000 && x >= b.X && x < b.X + b.Width && y >= b.Y && y < b.Y + b.Height; });
  return hit ? String(hit.kCGWindowOwnerPID) : '';
}`;

/** The input arrives as one JSON argument, so its text is never part of the script. */
const INPUT = `ObjC.import('CoreGraphics'); ObjC.import('AppKit');
function run(argv) {
  const i = JSON.parse(argv[0]), se = Application('System Events');
  const post = (type, x, y, button, count) => {
    const e = $.CGEventCreateMouseEvent(null, type, { x: x, y: y }, button);
    if (count) $.CGEventSetIntegerValueField(e, 1, count);
    $.CGEventPost(0, e); delay(0.04);
  };
  // System Events types a plain "a" for letters the keyboard lacks, so those lines are pasted. What
  // the person had copied goes back, and clipboard managers are asked not to keep the line.
  const paste = (text) => {
    const board = $.NSPasteboard.generalPasteboard, kept = $.NSMutableArray.array, items = board.pasteboardItems;
    for (let n = 0; n < Number(items.count); n++) {
      const from = items.objectAtIndex(n), copy = $.NSPasteboardItem.alloc.init, types = from.types;
      for (let t = 0; t < Number(types.count); t++) {
        const type = types.objectAtIndex(t), data = from.dataForType(type);
        if (!data.isNil()) copy.setDataForType(data, type);
      }
      kept.addObject(copy);
    }
    board.clearContents;
    const item = $.NSPasteboardItem.alloc.init;
    item.setStringForType($(text), $('public.utf8-plain-text'));
    item.setStringForType($(''), $('org.nspasteboard.TransientType'));
    board.writeObjects($.NSArray.arrayWithObject(item));
    se.keystroke('v', { using: 'command down' }); delay(0.4);
    board.clearContents;
    if (Number(kept.count)) board.writeObjects(kept);
  };
  if (i.type === 'click') {
    const right = i.button === 'right';
    post(5, i.x, i.y, 0);
    for (let n = 1; n <= i.count; n++) { post(right ? 3 : 1, i.x, i.y, right ? 1 : 0, n); post(right ? 4 : 2, i.x, i.y, right ? 1 : 0, n); }
  } else if (i.type === 'drag') {
    post(5, i.x, i.y, 0); post(1, i.x, i.y, 0, 1);
    for (let s = 1; s <= 10; s++) post(6, i.x + (i.toX - i.x) * s / 10, i.y + (i.toY - i.y) * s / 10, 0);
    post(2, i.toX, i.toY, 0, 1);
  } else if (i.type === 'scroll') {
    post(5, i.x, i.y, 0);
    for (let n = 0; n < i.amount; n++) { $.CGEventPost(0, $.CGEventCreateScrollWheelEvent(null, 1, 1, i.direction === 'up' ? 3 : -3)); delay(0.02); }
  } else if (i.type === 'type') {
    i.text.split('\\n').forEach((line, n) => { if (n) se.keyCode(36); if (/^[ -~\\t]*$/.test(line)) { if (line) se.keystroke(line); } else paste(line); });
  } else if (i.code !== undefined) se.keyCode(i.code, { using: i.using });
  else se.keystroke(i.char, { using: i.using });
}`;

export function macDriver(): ScreenDriver {
  const jxa = async (script: string, ...args: string[]): Promise<string> => {
    try {
      return (await exec("osascript", ["-l", "JavaScript", "-e", script, ...args], { timeoutMs: 60_000 })).toString("utf8").trim();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (/-1719|-25211|1002|assistive|not allowed/i.test(message)) {
        throw new Error("macOS hasn't given access yet. The person has to allow the app running clara-bridge in System Settings → Privacy & Security → Accessibility, then try again.");
      }
      throw e;
    }
  };
  let mayCapture = false;
  return {
    windows: async () => JSON.parse(await jxa(WINDOWS)) as { app: string; title: string }[],
    front: async () => JSON.parse(await jxa(FRONT)) as FrontWindow | null,
    pointer: async () => JSON.parse(await jxa(POINTER)) as { x: number; y: number },
    // A front window's id starts with its process id.
    owns: async (w, at) => (await jxa(TOP, String(at.x), String(at.y))) === w.id.split(":")[0],
    async capture(w, maxSide) {
      if (!mayCapture && !(mayCapture = (await jxa(MAY_CAPTURE)) === "true")) {
        throw new Error("macOS hasn't given access yet. The person has to allow the app running clara-bridge in System Settings → Privacy & Security → Screen Recording, restart it, then try again.");
      }
      const dir = await mkdtemp(join(tmpdir(), "clara-screen-"));
      const file = join(dir, "window.jpg");
      try {
        await exec("screencapture", ["-x", "-t", "jpg", "-R", `${w.x},${w.y},${w.width},${w.height}`, file]);
        const longest = Math.max(...Object.values(jpegSize(await readFile(file))));
        await exec("sips", [...(longest > maxSide ? ["-Z", String(maxSide)] : []), "-s", "formatOptions", "70", file]);
        const jpeg = await readFile(file);
        return { image: jpeg.toString("base64"), ...jpegSize(jpeg) };
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
    async open(app) {
      await exec("open", ["-a", app]);
    },
    async input(input: ScreenInput) {
      await jxa(INPUT, JSON.stringify(input.type === "key" ? { type: "key", ...macKey(input.key) } : input));
    },
  };
}
