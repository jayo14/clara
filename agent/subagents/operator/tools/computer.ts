import { defineWorkflowTool, type WorkflowStepToolContext } from "eve/tools";
import { createHook, sleep } from "eve/workflow";
import { ComputerInputSchema, computerHookToken, inputProblem } from "../../../lib/computer";
import { type ActionResult, beginAction, claraAct, currentDriver, personAct } from "../../../lib/computer-steps";
import { webUserId } from "../../../lib/principal";
import type { ComputerSignal } from "../../../../shared/computer";

/** How long Clara waits for the person before she gives up on this action. */
const WAIT_FOR_PERSON = "20m";

/**
 * Clara's browser (ADR 0013). The person watches each action, and can pause or take over at any
 * time: the next action then waits here and passes their clicks and typing to the page until they
 * hand back.
 */
export default defineWorkflowTool({
  description: [
    "Use a web browser that the user watches live. One action per call; each returns the page as an accessibility tree with element refs.",
    "Start with open, act on refs from the latest page, and use look after something changes. Name each step in a few words.",
    "Passwords, codes, payment details and signing in belong to the user: use handover with a reason and wait. When the call returns, they have handed back.",
    "Sending, ordering, publishing or deleting needs final: true and a description, and the user approves it first.",
  ].join("\n"),
  inputSchema: ComputerInputSchema,
  async execute(input, ctx): Promise<ActionResult> {
    "use workflow";
    const problem = inputProblem(input);
    if (problem) return { ok: false, error: problem };
    const ownerId = webUserId(ctx.session.auth.current);
    if (!ownerId) return { ok: false, error: "The computer needs a person signed in to the Clara web app, who can watch and take over." };
    const sessionId = ctx.session.parent?.rootSessionId ?? ctx.session.id;
    const step = ctx as unknown as WorkflowStepToolContext;

    const hook = createHook<ComputerSignal>({ token: computerHookToken(sessionId) });
    if (await hook.getConflict()) return { ok: false, error: "The computer is already busy. Make one call at a time." };
    try {
      const signals = hook[Symbol.asyncIterator]();
      const turn = await beginAction(step, ownerId, sessionId, input);
      if (turn.error) return { ok: false, error: turn.error };

      let driver = turn.driver;
      const userDrove = driver !== "clara";
      while (driver !== "clara") {
        const signal = await Promise.race([signals.next(), sleep(WAIT_FOR_PERSON).then(() => null)]);
        if (signal === null || signal.done) return { ok: false, error: "The user didn't hand the computer back. Finish with what you have.", userDrove };
        if (signal.value.type === "act") await personAct(step, ownerId, sessionId, signal.value.action);
        driver = await currentDriver(ownerId, sessionId);
      }
      // After the person drove, the page may be anything: look before doing what was planned.
      const result = await claraAct(step, ownerId, sessionId, userDrove && input.action !== "open" ? { ...input, action: "look", ref: undefined } : input);
      return userDrove ? { ...result, userDrove } : result;
    } finally {
      hook.dispose();
    }
  },
});
