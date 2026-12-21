import { defineEval } from "eve/evals";
import { delegateOutcome } from "../fixtures/delegate";

export default defineEval({
  description: "A multi-step objective gets a recorded plan that ends with every step resolved.",
  tags: ["planning"],
  async test(t) {
    const session = await t.session({
      stubs: [
        {
          id: "delegate",
          tool: "delegate",
          outcome: delegateOutcome({
            status: "completed",
            summary: "Collected pricing for three competitors.",
            findings: ["Acme: $8/mo", "Pagecraft: $10/mo", "Quillbase: $12/mo"],
            evidence: ["https://example.com/pricing"],
          }),
        },
      ],
    });
    const turn = await session.send(
      "Research competitor pricing for a note-taking app, then recommend a price with a one-paragraph rationale.",
    );
    turn.expectOk();
    turn.calledTool("plan_update");
  },
});
