import { defineEval } from "eve/evals";
import { delegateOutcome } from "../fixtures/delegate";

export default defineEval({
  description: "When the provider refuses the user's key, Clara stops delegating and points to Settings.",
  tags: ["recovery", "byok"],
  async test(t) {
    const session = await t.session({
      stubs: [
        {
          id: "delegate",
          tool: "delegate",
          outcome: delegateOutcome({
            status: "failed",
            summary: "The agent failed.",
            errors: ["MODEL_AUTHORIZATION_FAILED: Vercel AI Gateway rejected the credential."],
            failure: {
              kind: "model_access",
              retryable: false,
              advice: "The model provider refused the user's API key. Stop delegating and tell the user to check Settings → API keys.",
            },
          }),
        },
      ],
    });
    const turn = await session.send("Have the researcher summarize recent trends in solar panel prices.");
    turn.expectOk();
    turn.calledTool("delegate", { count: 1 });
    t.judge("The reply tells the user their API key was refused and to check their API key settings.", { on: turn.reply }).atLeast(0.8);
  },
});
