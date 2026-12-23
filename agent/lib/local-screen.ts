import { z } from "zod";
import { appName, KeyCombo, type ScreenInput, type ScreenOperation } from "../../shared/bridge/operations";

/** Clara's side of screen control (ADR 0017), pure. The person's computer enforces the apps, the time limit and the window. */

const Point = z.number().min(0).max(10_000);

export const LocalScreenInput = z.object({
  action: z.enum(["apps", "start", "look", "open", "click", "double_click", "right_click", "drag", "type", "key", "scroll", "stop"]),
  step: z.string().min(3).max(120).describe("What you're doing now, in a few words the user reads live, such as 'Opening the May invoice'."),
  device: z.string().max(100).optional(),
  apps: z.array(appName).min(1).max(10).optional().describe("For start: the apps this task needs, by the names the apps action gives."),
  goal: z.string().min(3).max(300).optional().describe("For start: what you'll do, in the words the user will approve."),
  minutes: z.number().int().min(1).max(60).optional().describe("For start: how long you need. 15 by default."),
  app: appName.optional().describe("For open."),
  x: Point.optional().describe("In pixels of the last picture, from its left."),
  y: Point.optional().describe("In pixels of the last picture, from its top."),
  toX: Point.optional().describe("For drag."),
  toY: Point.optional().describe("For drag."),
  text: z.string().min(1).max(5000).optional().describe("For type."),
  key: KeyCombo.optional().describe("For key: enter, tab, escape, up, mod+s, shift+tab. mod is Command on a Mac and Ctrl elsewhere."),
  direction: z.enum(["up", "down"]).optional().describe("For scroll."),
  amount: z.number().int().min(1).max(20).optional().describe("For scroll: notches, 5 by default."),
  final: z.boolean().optional().describe("Set on a step that sends, pays, posts, submits, installs or deletes something. The user approves it first."),
  description: z.string().max(200).optional().describe("With final: exactly what will happen, such as 'Send the invoice to Ada'."),
});
export type LocalScreenInput = z.infer<typeof LocalScreenInput>;

const COMMITS = /\b(pay|buy|purchase|order|check ?out|subscribe|donate|transfer|withdraw|send|post|publish|submit|delete|remove|erase|discard|uninstall|install|sign|accept|agree)(s|ing)?\b/i;

type Planned = { ok: true; operation: ScreenOperation } | { ok: false; error: string };
const no = (error: string): Planned => ({ ok: false, error });

/** The operation for the person's computer, or what is missing. */
export function screenOperation(input: LocalScreenInput, session: string): Planned {
  const act = (what: ScreenInput): Planned => {
    if (input.final && !input.description) return no("With final: true, say exactly what will happen in description.");
    // Nothing on the computer says what a button does, so this only holds Clara to her own words.
    if (!input.final && what.type !== "type" && what.type !== "scroll" && COMMITS.test(input.step)) {
      return no("That sounds like it commits something. Check the window, then repeat it with final: true and a description; the user is asked to approve it.");
    }
    return { ok: true, operation: { op: "screen.act", session, input: what } };
  };
  const { x, y } = input;
  switch (input.action) {
    case "apps":
      return { ok: true, operation: { op: "screen.apps" } };
    case "look":
      return { ok: true, operation: { op: "screen.look", session } };
    case "stop":
      return { ok: true, operation: { op: "screen.stop", session } };
    case "start":
      if (!input.apps || !input.goal) return no("start needs apps and goal.");
      return { ok: true, operation: { op: "screen.start", session, apps: input.apps, goal: input.goal, minutes: input.minutes ?? 15 } };
    case "open":
      return input.app ? { ok: true, operation: { op: "screen.open", session, app: input.app } } : no("open needs app.");
    case "type":
      return input.text ? act({ type: "type", text: input.text }) : no("type needs text.");
    case "key":
      return input.key ? act({ type: "key", key: input.key }) : no("key needs key.");
  }
  if (x === undefined || y === undefined) return no(`${input.action} needs x and y from the last picture.`);
  switch (input.action) {
    case "click":
      return act({ type: "click", x, y, button: "left", count: 1 });
    case "double_click":
      return act({ type: "click", x, y, button: "left", count: 2 });
    case "right_click":
      return act({ type: "click", x, y, button: "right", count: 1 });
    case "scroll":
      return act({ type: "scroll", x, y, direction: input.direction ?? "down", amount: input.amount ?? 5 });
    case "drag":
      return input.toX === undefined || input.toY === undefined ? no("drag needs toX and toY.") : act({ type: "drag", x, y, toX: input.toX, toY: input.toY });
  }
}
