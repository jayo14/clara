import { defineWorkflowTool, toolOutput, toolOutputPart } from "eve/tools";
import { LocalScreenInput, screenOperation } from "../lib/local-screen";
import { runOnDevice } from "../lib/local-run";

/** Clara uses apps on the person's own computer (ADR 0017). The computer allows only the apps they chose. */
export default defineWorkflowTool({
  description: [
    "See and use apps on the user's own computer, one action per call. Prefer local_files, local_shell or a connector when they can do the job.",
    "Begin with apps to see what the user allowed, then start with a goal: they approve it. Then open an app. Every step returns a picture of the window in front; take x and y from the latest one.",
    "If a result says the person is active, look again, and stop if it repeats. Passwords, codes and payment details are theirs to type. Use stop when you're done.",
    "A step that sends, pays, posts, installs or deletes needs final: true and a description, and they approve it first.",
  ].join("\n"),
  inputSchema: LocalScreenInput,
  async execute(input, ctx): Promise<Record<string, unknown>> {
    "use workflow";
    const planned = screenOperation(input, ctx.session.parent?.rootSessionId ?? ctx.session.id);
    if (!planned.ok) return planned;
    return runOnDevice(ctx, input.device, planned.operation);
  },
  toModelOutput(output) {
    const { image, ...rest } = output;
    if (typeof image !== "string") return toolOutput.text(JSON.stringify(rest));
    return toolOutput.content([toolOutputPart.text(JSON.stringify(rest)), toolOutputPart.file(image, { mediaType: "image/jpeg" })]);
  },
});
