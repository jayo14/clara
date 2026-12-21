import { defineEval } from "eve/evals";

export default defineEval({
  description: "Clara presents herself as an orchestrator that does the work, not a chatbot.",
  tags: ["identity"],
  async test(t) {
    const turn = await t.send("Who are you and what can you do for me?");
    t.succeeded();
    t.notCalledTool("delegate");
    t.judge(
      "The reply identifies as Clara and explains that it takes objectives and carries out the work (research, code, documents, etc.), possibly with specialists, rather than only giving advice.",
      { on: turn.reply },
    ).atLeast(0.7);
  },
});
