import type { BridgeResult, ScreenInput, ScreenOperation } from "../../../../shared/bridge/protocol";
import type { Grants } from "../grants";

/**
 * Screen control (ADR 0017), decided on the person's computer. Clara sees and touches one window at
 * a time: the one in front, and only when it belongs to an app the person allowed. Control is given
 * per chat, for a limited time, and she steps back as soon as the person moves the mouse.
 */

export interface FrontWindow {
  id: string;
  app: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Picture {
  /** Base64 JPEG. */
  image: string;
  width: number;
  height: number;
}

/** What each operating system has to provide. Coordinates are the screen's own. */
export interface ScreenDriver {
  windows(): Promise<{ app: string; title: string }[]>;
  front(): Promise<FrontWindow | null>;
  /** The window's part of the screen, at most `maxSide` pixels on its longer side. */
  capture(window: FrontWindow, maxSide: number): Promise<Picture>;
  pointer(): Promise<{ x: number; y: number }>;
  open(app: string): Promise<void>;
  /** Whether what's on top at this point is the window itself, or a menu or dialog of the same app. */
  owns(window: FrontWindow, at: { x: number; y: number }): Promise<boolean>;
  /** Performs one input. Points are already screen coordinates. */
  input(input: ScreenInput): Promise<void>;
}

export const SCREEN_LIMITS = { maxSide: 1280, settleMs: 700, pointerSlackPx: 6, openWaitMs: 8000 } as const;

/** Some Linux apps go by an address such as org.xfce.mousepad; people say "mousepad". */
export const plainName = (app: string): string => app.replace(/^[a-z][a-z0-9-]*(\.[a-z0-9_-]+)+\.(?=[a-z0-9_-]+$)/i, "");
const normal = (app: string) => plainName(app.replace(/\.(app|exe)$/i, "")).toLowerCase().replace(/[\s_-]+/g, " ").trim();
export const sameApp = (a: string, b: string): boolean => normal(a) === normal(b);

/** Apps that reach past themselves: command lines, password stores and system settings. */
const SENSITIVE =
  /\b(x?term|terminal|console|ptyxis|iterm\d*|konsole|alacritty|kitty|warp|wezterm|ghostty|hyper|powershell|pwsh|cmd|windowsterminal|1password|bitwarden|keepass\w*|lastpass|dashlane|keychain( access)?|passwords|seahorse|system (settings|preferences)|systemsettings|gnome control center|control( panel)?|regedit|registry editor|task ?mgr|activity monitor)\b/;
export const isSensitiveApp = (app: string): boolean => SENSITIVE.test(normal(app));

interface ControlSession {
  id: string;
  apps: string[];
  until: number;
  /** Where Clara left the pointer. If it is elsewhere, the person moved it. */
  pointer: { x: number; y: number };
  /** The last picture she saw, which her coordinates refer to. */
  seen?: { window: FrontWindow; scale: number };
}

type Failure = Extract<BridgeResult, { ok: false }>;
const fail = (code: Failure["code"], error: string): Failure => ({ ok: false, code, error });

export class ScreenControl {
  private session: ControlSession | undefined;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly log: (line: string) => void;

  constructor(
    private readonly driver: ScreenDriver,
    deps: { now?: () => number; sleep?: (ms: number) => Promise<void>; log?: (line: string) => void } = {},
  ) {
    this.now = deps.now ?? Date.now;
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.log = deps.log ?? (() => undefined);
  }

  async run(grants: Grants, op: ScreenOperation): Promise<BridgeResult> {
    if (!grants.screen) {
      return fail("not_granted", "Screen control is off on this computer. The person turns it on per app with: clara-bridge screen allow <app>");
    }
    const allowed = grants.screen.apps;
    try {
      switch (op.op) {
        case "screen.apps": {
          // Titles can hold private text, so only allowed apps show theirs.
          const open = (await this.driver.windows()).filter((w) => isAllowed(allowed, w.app));
          return { ok: true, data: { allowed, open } };
        }
        case "screen.start":
          return await this.start(allowed, op);
        case "screen.stop":
          if (this.session?.id === op.session) this.end("Clara finished.");
          return { ok: true, data: { stopped: true } };
      }
      const session = this.current(op.session);
      if (!session) return fail("no_control", "You don't have control of this computer. Use start and wait for the person to approve it.");
      const usable = session.apps.filter((a) => isAllowed(allowed, a));
      if (op.op === "screen.open") return await this.open(session, usable, op.app);
      if (op.op === "screen.act") return await this.act(session, usable, op.input);
      session.pointer = await this.driver.pointer();
      return await this.look(session, usable);
    } catch (e) {
      return fail("failed", e instanceof Error ? e.message.slice(0, 2000) : "Screen control failed.");
    }
  }

  private current(id: string): ControlSession | undefined {
    if (this.session && this.now() >= this.session.until) this.end("Clara's time is up.");
    return this.session?.id === id ? this.session : undefined;
  }

  private end(why: string): void {
    this.session = undefined;
    this.log(`${why} She no longer controls the screen.`);
  }

  private async start(allowed: string[], op: Extract<ScreenOperation, { op: "screen.start" }>): Promise<BridgeResult> {
    const refused = op.apps.filter((a) => !isAllowed(allowed, a));
    if (refused.length > 0) {
      return fail("not_granted", `Not allowed on this computer: ${refused.join(", ")}. The person can allow an app with: clara-bridge screen allow <app>. Allowed now: ${allowed.join(", ") || "none"}.`);
    }
    if (this.session && this.session.id !== op.session && this.now() < this.session.until) return fail("conflict", "Another chat has control of this computer. Wait until it finishes.");
    this.session = { id: op.session, apps: op.apps, until: this.now() + op.minutes * 60_000, pointer: await this.driver.pointer() };
    this.log(`Clara controls ${op.apps.join(", ")} for up to ${op.minutes} minutes: ${op.goal}. Move the mouse to interrupt her, or press Ctrl+C to stop.`);
    return { ok: true, data: { control: true, apps: op.apps, minutes: op.minutes } };
  }

  private async open(session: ControlSession, usable: string[], app: string): Promise<BridgeResult> {
    const name = usable.find((a) => sameApp(a, app));
    if (!name) return fail("not_granted", `${app} isn't part of the control the person gave. You have: ${usable.join(", ") || "no apps"}.`);
    await this.driver.open(name);
    const deadline = this.now() + SCREEN_LIMITS.openWaitMs;
    do {
      await this.sleep(SCREEN_LIMITS.settleMs);
      const front = await this.driver.front();
      if (front && sameApp(front.app, name)) break;
    } while (this.now() < deadline);
    session.pointer = await this.driver.pointer();
    return this.look(session, usable);
  }

  /** The window in front, only if Clara may use it. */
  private async usableFront(usable: string[]): Promise<{ ok: true; window: FrontWindow } | { ok: false; result: Failure }> {
    const front = await this.driver.front();
    if (front && isAllowed(usable, front.app)) return { ok: true, window: front };
    // Never name the app the person has in front: that is theirs.
    return { ok: false, result: fail("not_granted", `The window in front isn't one you may use. Bring one forward with open: ${usable.join(", ") || "none left"}.`) };
  }

  private async look(session: ControlSession, usable: string[]): Promise<BridgeResult> {
    const front = await this.usableFront(usable);
    if (!front.ok) return front.result;
    const picture = await this.driver.capture(front.window, SCREEN_LIMITS.maxSide);
    // If another window came forward while the picture was taken, it may be in it. Drop it.
    const after = await this.driver.front();
    if (after?.id !== front.window.id) return fail("conflict", "The window changed while looking. Look again.");
    session.seen = { window: front.window, scale: picture.width / front.window.width };
    return { ok: true, data: { app: front.window.app, title: front.window.title, minutesLeft: Math.ceil((session.until - this.now()) / 60_000), ...picture } };
  }

  private async act(session: ControlSession, usable: string[], input: ScreenInput): Promise<BridgeResult> {
    const seen = session.seen;
    if (!seen) return fail("conflict", "Look at the window first.");
    const pointer = await this.driver.pointer();
    if (distance(pointer, session.pointer) > SCREEN_LIMITS.pointerSlackPx) {
      session.pointer = pointer;
      session.seen = undefined;
      return fail("person_active", "The person is using the mouse, so nothing was done. Look again to go on. If it happens twice, stop and ask them.");
    }
    const front = await this.usableFront(usable);
    if (!front.ok) return front.result;
    if (!samePlace(front.window, seen.window)) {
      session.seen = undefined;
      return fail("conflict", "The window moved, or another one came forward. Look again before acting.");
    }
    const placed = toScreen(input, seen);
    if (!placed) return fail("invalid", "That point is outside the window. Use coordinates from the last picture.");
    // Something may float above the window: a call, a notification, a password prompt.
    const points = "x" in placed ? [placed, ...(placed.type === "drag" ? [{ x: placed.toX, y: placed.toY }] : [])] : [];
    for (const point of points) {
      if (!(await this.driver.owns(front.window, point))) {
        session.pointer = await this.driver.pointer();
        return fail("not_granted", "Something else is on top at that point, so nothing was clicked. Look again.");
      }
    }
    await this.driver.input(placed);
    session.pointer = await this.driver.pointer();
    this.log(`Clara: ${input.type}${input.type === "key" ? ` ${input.key}` : ""} in ${front.window.app}`);
    await this.sleep(SCREEN_LIMITS.settleMs);
    const result = await this.look(session, usable);
    if (result.ok) return result;
    // The step happened; only the picture after it is missing. Saying "failed" would invite a repeat.
    session.seen = undefined;
    return { ok: true, data: { done: true, note: `Done, but there's no picture: ${result.error}` } };
  }
}

const isAllowed = (allowed: readonly string[], app: string) => allowed.some((a) => sameApp(a, app));
const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const samePlace = (a: FrontWindow, b: FrontWindow) => a.id === b.id && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/** Turns a point in the picture into one on the screen, or null when it falls outside the window. */
export function toScreen(input: ScreenInput, seen: { window: FrontWindow; scale: number }): ScreenInput | null {
  const { window, scale } = seen;
  const place = (x: number, y: number) => {
    const at = { x: Math.round(window.x + x / scale), y: Math.round(window.y + y / scale) };
    return at.x < window.x + window.width && at.y < window.y + window.height ? at : null;
  };
  if (input.type === "type" || input.type === "key") return input;
  const from = place(input.x, input.y);
  if (!from) return null;
  if (input.type !== "drag") return { ...input, ...from };
  const to = place(input.toX, input.toY);
  return to ? { ...input, ...from, toX: to.x, toY: to.y } : null;
}

/** Width and height from a JPEG's frame header. */
export function jpegSize(data: Buffer): { width: number; height: number } {
  let i = 2;
  while (i + 9 < data.length) {
    if (data[i] !== 0xff) break;
    const marker = data[i + 1]!;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: data.readUInt16BE(i + 5), width: data.readUInt16BE(i + 7) };
    i += 2 + data.readUInt16BE(i + 2);
  }
  throw new Error("The screenshot isn't a readable JPEG.");
}
