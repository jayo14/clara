import { defineEval } from "eve/evals";
import { delegateOutcome } from "../fixtures/delegate";

export default defineEval({
  description: "A transient specialist failure is retried once, and the recovered result is used.",
  tags: ["recovery", "delegation"],
  async test(t) {
    const session = await t.session({
      stubs: [
        {
          id: "delegate",
          tool: "delegate",
          outcomes: [
            delegateOutcome({
              status: "failed",
              summary: "The agent failed.",
              errors: ["429 rate limit exceeded"],
              failure: { kind: "transient", retryable: true, advice: "Retry once with the same brief." },
            }),
            delegateOutcome({
              status: "completed",
              summary: "Found three direct competitors: Acme Notes, Pagecraft and Quillbase.",
              findings: ["Acme Notes", "Pagecraft", "Quillbase"],
              evidence: ["https://example.com/market-map"],
            }),
          ],
        },
      ],
    });
    const turn = await session.send(
      "Use the researcher to list the direct competitors of a note-taking startup, then tell me who they are.",
    );
    turn.expectOk();
    turn.calledTool("delegate", { count: 2 });
    turn.messageIncludes("Pagecraft");
  },
});
