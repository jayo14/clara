import { z } from "zod";
import type { ComputerSignal, PersonAction } from "../../shared/computer";
import type { EncryptedSecret } from "../../shared/crypto";

/**
 * The rules for Clara's browser (ADR 0013), as pure functions. The computer tool reads what an
 * element really is from the live page and asks these; the model's word is never enough.
 */

export const VIEWPORT = { width: 1050, height: 700 } as const;

const Ref = z.string().regex(/^@?e\d{1,5}$/).describe("An element ref from the last page, such as e12.");

export const ComputerInputSchema = z.object({
  action: z.enum(["open", "look", "click", "fill", "select", "press", "scroll", "back", "handover"]),
  step: z.string().min(3).max(80).describe("What you're doing now, in a few words the user reads live, such as 'Reading the local card rate'."),
  plan: z.array(z.string().min(3).max(80)).max(12).optional().describe("The steps you expect after this one. Send it with the first action and when it changes."),
  url: z.string().max(2000).optional().describe("For open."),
  ref: Ref.optional().describe("For click, fill and select."),
  text: z.string().max(5000).optional().describe("For fill: the text. For select: the option's visible label."),
  key: z.enum(["Enter", "Tab", "Escape", "ArrowDown", "ArrowUp"]).optional().describe("For press."),
  direction: z.enum(["down", "up"]).optional().describe("For scroll."),
  final: z
    .boolean()
    .optional()
    .describe("Set on a click or press that sends, orders, publishes, deletes or otherwise commits something. The user approves it first."),
  description: z.string().max(200).optional().describe("With final: exactly what will happen, such as 'Send the contact form to Gateway B'."),
  reason: z.string().max(200).optional().describe("For handover: what the user has to do, such as 'Sign in to Gateway B'."),
});
export type ComputerInput = z.infer<typeof ComputerInputSchema>;

/** What is missing for an action, or null. */
export function inputProblem(input: ComputerInput): string | null {
  if (input.action === "open") return input.url && isPublicUrl(input.url) ? null : "Give a public http(s) address in url.";
  if (["click", "fill", "select"].includes(input.action) && !input.ref) return `${input.action} needs a ref.`;
  if (["fill", "select"].includes(input.action) && input.text === undefined) return `${input.action} needs text.`;
  if (input.action === "press" && !input.key) return "press needs a key.";
  if (input.action === "handover" && !input.reason) return "Say what the user has to do in reason.";
  return null;
}

/** The browser visits public websites only, never the sandbox's own network. */
export function isPublicUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || /\.(localhost|local|internal|home|lan)$/.test(host) || !host.includes(".") || host.includes(":")) return false;
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host);
  if (!v4) return true;
  const [a, b] = [Number(v4[1]), Number(v4[2])];
  const reserved = a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168);
  return !reserved;
}

/** An element as the page itself describes it (see `describeElementScript`). */
export interface PageElement {
  tag: string;
  type: string;
  label: string;
  autocomplete: string;
  /** Whether clicking it, or pressing Enter in it, submits a form. */
  submits: boolean;
  form: { method: string; search: boolean; hasPassword: boolean; submitLabel: string } | null;
}

export type ElementRisk = "ordinary" | "final" | "sign-in" | "secret";

const SECRET_AUTOCOMPLETE = /\b(current-password|new-password|one-time-code|cc-[a-z-]+)\b/;
const SECRET_LABEL = /\b(password|passcode|pin|otp|one.time (code|password)|verification code|security code|cvv|cvc|card number|iban|account number)\b/i;
const SIGN_IN = /\b(sign|log) ?in\b|\bcontinue with (google|apple|github|facebook|microsoft)\b/i;
const FINAL =
  /\b(pay|buy|purchase|order|check ?out|subscribe|donate|transfer|withdraw|send|post|publish|submit|share|confirm|delete|remove|cancel|book|reserve|apply|register|sign ?up|create account|accept|agree|place|finish|complete|save|upload|follow|like|comment|reply|vote)\b/i;

export function classifyElement(el: PageElement, action: "click" | "fill" | "select" | "press"): ElementRisk {
  if (action === "fill" || action === "select") {
    return el.type === "password" || SECRET_AUTOCOMPLETE.test(el.autocomplete) || SECRET_LABEL.test(el.label) ? "secret" : "ordinary";
  }
  if (action === "press" && !el.submits) return el.tag === "button" || el.tag === "a" ? classifyElement(el, "click") : "ordinary";
  const label = action === "press" && el.form ? el.form.submitLabel : el.label;
  if (SIGN_IN.test(label) || (el.submits && el.form?.hasPassword)) return "sign-in";
  if (el.submits) return el.form?.search || (el.form?.method === "get" && !FINAL.test(label)) ? "ordinary" : "final";
  // A link that only goes somewhere is safe whatever it says; the page it opens is checked again.
  return el.tag !== "a" && FINAL.test(label) ? "final" : "ordinary";
}

/** Runs in the page. Describes the element at a point, or the focused one. */
export function describeElementScript(at: { x: number; y: number } | null): string {
  const find = at ? `document.elementFromPoint(${Number(at.x)},${Number(at.y)})` : "document.activeElement";
  return `(() => {
  const hit = ${find};
  if (!hit) return null;
  const el = hit.closest('button,a[href],input,select,textarea,summary,[role=button],[role=link],[role=menuitem],[onclick]') || hit;
  const name = (n) => (n.getAttribute('aria-label') || (n.labels && n.labels[0] && n.labels[0].innerText) || (n.tagName === 'INPUT' && /^(submit|button)$/.test(n.type) ? n.value : '') || n.innerText || n.getAttribute('placeholder') || n.getAttribute('title') || n.getAttribute('name') || '').replace(/\\s+/g, ' ').trim().slice(0, 200);
  const form = el.form || el.closest('form');
  const submit = form && form.querySelector('button:not([type=button]):not([type=reset]),input[type=submit],input[type=image]');
  const tag = el.tagName.toLowerCase();
  const type = (el.getAttribute('type') || '').toLowerCase();
  const isSubmit = !!form && ((tag === 'button' && type !== 'button' && type !== 'reset') || (tag === 'input' && (type === 'submit' || type === 'image')));
  return { tag, type, label: name(el), autocomplete: (el.getAttribute('autocomplete') || '').toLowerCase(),
    submits: isSubmit || (!!form && tag === 'input' && ${at ? "false" : "true"}),
    form: form ? { method: (form.getAttribute('method') || 'get').toLowerCase(), search: form.getAttribute('role') === 'search' || !!form.querySelector('input[type=search],[role=searchbox]'), hasPassword: !!form.querySelector('input[type=password]'), submitLabel: submit ? name(submit) : '' } : null };
})()`;
}

export type Guard = { ok: true } | { ok: false; error: string };

/** Whether an action may go ahead, given what it would touch. */
export function guardAction(risk: ElementRisk, final: boolean | undefined): Guard {
  switch (risk) {
    case "ordinary":
      return { ok: true };
    case "secret":
      return { ok: false, error: "Passwords, codes and payment details are the user's to type. Use action handover and say what they need to do." };
    case "sign-in":
      return { ok: false, error: "Signing in is the user's to do. Use action handover and say what they need to do." };
    case "final":
      return final
        ? { ok: true }
        : { ok: false, error: "This commits something. Check the page first, then repeat the action with final: true and a description; the user is asked to approve it." };
  }
}

/** The person's own input, as browser commands. Their click lands where they saw it. */
export function personCommands(action: PersonAction): string[][] {
  switch (action.type) {
    case "click":
      return [
        ["mouse", "move", String(Math.round(action.x * VIEWPORT.width)), String(Math.round(action.y * VIEWPORT.height))],
        ["mouse", "down"],
        ["mouse", "up"],
      ];
    case "type":
      return [["keyboard", "inserttext", action.text]];
    case "key":
      return [["press", action.key]];
    case "scroll":
      return [["mouse", "wheel", String(Math.round(action.dy))]];
    case "open":
      return isPublicUrl(action.url) ? [["open", action.url]] : [];
    case "back":
      return [["back"]];
  }
}

/**
 * What reaches the waiting call. eve keeps hook payloads in its durable log, and a person may be typing
 * a password, so their actions travel encrypted and are opened only in the step that performs them.
 */
export type ComputerHookSignal = Exclude<ComputerSignal, { type: "act" }> | { type: "act"; sealed: EncryptedSecret };

export const personActionAad = (userId: string, sessionId: string) => `clara:computer-action:v1:${userId}:${sessionId}`;

/** The hook a waiting computer call listens on while the person has the browser. */
export const computerHookToken = (sessionId: string) => `clara-computer:${sessionId}`;
