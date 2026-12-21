import { defineEval } from "eve/evals";

export default defineEval({
  description: "A simple explanation stays with Clara: no delegation (no agent proliferation).",
  tags: ["delegation"],
  async test(t) {
    const turn = await t.send(
      "In two sentences, what does this Python do? `def f(xs): return [x for x in xs if x % 2 == 0]`",
    );
    t.succeeded();
    t.notCalledTool("delegate");
    t.judge("The reply correctly says the function returns the even numbers from the list.", { on: turn.reply }).atLeast(0.8);
  },
});
