import type { ScreenInput } from "../../../../shared/bridge/protocol";
import { type FrontWindow, jpegSize, plainName, sameApp, type ScreenDriver } from "./control";
import { exec, launch, onPath } from "./exec";

/** Linux on X11, with xdotool for input and ImageMagick for pictures. An app's name is its window class. */

const KEYS: Record<string, string> = {
  mod: "ctrl", enter: "Return", tab: "Tab", escape: "Escape", backspace: "BackSpace", delete: "Delete", space: "space",
  up: "Up", down: "Down", left: "Left", right: "Right", home: "Home", end: "End", pageup: "Prior", pagedown: "Next",
};
export const linuxKey = (combo: string): string => combo.split("+").map((k) => KEYS[k] ?? (/^f\d+$/.test(k) ? k.toUpperCase() : k)).join("+");

const NEEDS = "Screen control on Linux needs xdotool, xprop and ImageMagick. On Debian or Ubuntu: sudo apt install xdotool x11-utils imagemagick";

/** The app's name from `WM_CLASS(STRING) = "instance", "Class"`. */
export const windowClass = (props: string): string => /"((?:[^"\\]|\\.)*)"\s*$/.exec(props.trim())?.[1] ?? "";

export function windowPlace(info: string): { x: number; y: number; width: number; height: number } {
  const read = (label: string) => {
    const found = new RegExp(`${label}:\\s+(-?\\d+)`).exec(info);
    if (!found) throw new Error("Couldn't read where the window is.");
    return Number(found[1]);
  };
  return { x: read("Absolute upper-left X"), y: read("Absolute upper-left Y"), width: read("Width"), height: read("Height") };
}

/** A window that closed while the list was read. A missing tool is still an error. */
function gone(e: Error): { app: string; title: string } {
  if (/needs/.test(e.message)) throw e;
  return { app: "", title: "" };
}

/** xdotool's arguments for one input. */
export function linuxInput(input: ScreenInput): string[] {
  // Not --sync: that waits for movement, so it hangs when the pointer is already there.
  const move = (x: number, y: number) => ["mousemove", String(x), String(y), "sleep", "0.05"];
  switch (input.type) {
    case "click":
      return [...move(input.x, input.y), "click", "--repeat", String(input.count), "--delay", "80", input.button === "right" ? "3" : "1"];
    case "drag":
      return [...move(input.x, input.y), "mousedown", "1", ...move(input.toX, input.toY), "mouseup", "1"];
    case "type":
      return ["type", "--delay", "12", "--file", "-"];
    case "key":
      return ["key", "--clearmodifiers", linuxKey(input.key)];
    case "scroll":
      return [...move(input.x, input.y), "click", "--repeat", String(input.amount), "--delay", "30", input.direction === "up" ? "4" : "5"];
  }
}

export function linuxDriver(): ScreenDriver {
  const xdotool = async (args: readonly string[], input?: string): Promise<string> => {
    if (!process.env.DISPLAY || process.env.XDG_SESSION_TYPE === "wayland") {
      throw new Error("Screen control on Linux needs an X11 session. Log out and pick an Xorg session, or use folders and commands instead.");
    }
    const out = await exec("xdotool", args, { input, timeoutMs: 60_000, missing: NEEDS });
    return out.toString("utf8").trim();
  };
  const fields = (out: string) => Object.fromEntries(out.split("\n").map((l) => l.split("=") as [string, string]));
  // xdotool can't read the class in the version most distributions ship.
  const classOf = async (id: string) => windowClass((await exec("xprop", ["-id", id, "WM_CLASS"], { missing: NEEDS })).toString("utf8"));
  const about = async (id: string, ...args: string[]) => (await exec("xwininfo", ["-id", id, ...args], { missing: NEEDS })).toString("utf8");
  /** The window manager's frame around a window: its ancestor just under the root. */
  const frameOf = async (id: string): Promise<number> => {
    let current = Number(id);
    for (let depth = 0; depth < 10; depth++) {
      const tree = await about(String(current), "-children");
      const root = Number(/Root window id: (0x[0-9a-f]+)/.exec(tree)?.[1]);
      const parent = Number(/Parent window id: (0x[0-9a-f]+)/.exec(tree)?.[1]);
      if (!parent || parent === root) return current;
      current = parent;
    }
    return current;
  };
  const describe = async (id: string) => {
    const [app, title] = await Promise.all([classOf(id), xdotool(["getwindowname", id])]);
    return { app, title };
  };
  const list = async () => {
    const ids = (await xdotool(["search", "--onlyvisible", "--name", ".+"]).catch(() => "")).split("\n").filter(Boolean).slice(0, 60);
    const found = await Promise.all(ids.map(async (id) => ({ id, ...(await describe(id).catch(gone)) })));
    return found.filter((w) => w.app !== "");
  };
  return {
    windows: async () => (await list()).map(({ app, title }) => ({ app, title })),
    async front(): Promise<FrontWindow | null> {
      const id = await xdotool(["getactivewindow"]).catch((e: Error) => {
        if (/needs/.test(e.message)) throw e;
        return ""; // No window is in front.
      });
      if (!id) return null;
      // xdotool's own geometry is off by the title bar, which would show and click a neighbour.
      const [named, info] = await Promise.all([describe(id), about(id)]);
      return { id, ...named, ...windowPlace(info) };
    },
    async capture(w, maxSide) {
      const jpeg = await exec(
        "import",
        ["-silent", "-window", "root", "-crop", `${w.width}x${w.height}+${w.x}+${w.y}`, "+repage", "-resize", `${maxSide}x${maxSide}>`, "-quality", "70", "jpg:-"],
        { missing: NEEDS },
      );
      return { image: jpeg.toString("base64"), ...jpegSize(jpeg) };
    },
    async pointer() {
      const p = fields(await xdotool(["getmouselocation", "--shell"]));
      return { x: Number(p.X), y: Number(p.Y) };
    },
    async owns(w, at) {
      const under = fields(await xdotool(["mousemove", String(at.x), String(at.y), "sleep", "0.05", "getmouselocation", "--shell"])).WINDOW ?? "0";
      if (Number(under) === (await frameOf(w.id))) return true;
      return sameApp(await classOf(under).catch(() => ""), w.app);
    },
    async open(app) {
      const running = (await list()).find((w) => sameApp(w.app, app));
      if (running) return void (await xdotool(["windowactivate", running.id]));
      const program = [app, app.toLowerCase(), app.toLowerCase().replace(/\s+/g, "-"), plainName(app).toLowerCase()].find(onPath);
      if (!program) throw new Error(`${app} isn't open and there's no program by that name. Ask the person to open it.`);
      await launch(program, []);
    },
    async input(input) {
      if (input.type !== "type") return void (await xdotool(linuxInput(input)));
      // Enter is pressed on its own: typed right after a letter the keyboard lacks, it gets lost.
      for (const [n, line] of input.text.replace(/\r\n?/g, "\n").split("\n").entries()) {
        if (n > 0) await xdotool(["key", "--clearmodifiers", "Return"]);
        if (line) await xdotool(linuxInput(input), line);
      }
    },
  };
}
