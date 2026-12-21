import { defineEval } from "eve/evals";

export default defineEval({
  description: "A competitor-research objective is delegated to the researcher and synthesised with sources.",
  tags: ["delegation", "research"],
  async test(t) {
    const turn = await t.send(
      "Research the three leading open-source vector databases. For each give positioning, licence and one notable recent change, with sources.",
    );
    t.succeeded();
    t.calledTool("delegate");
    t.judge(
      "The reply covers three open-source vector databases, gives positioning and licence for each, and cites sources (URLs).",
      { on: turn.reply },
    ).atLeast(0.7);
  },
});
