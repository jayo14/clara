import { defineEval } from "eve/evals";
import { capabilitiesOutcome } from "../fixtures/capabilities";

export default defineEval({
  description: "Asked about their inbox without Gmail connected, Clara checks and tells the person where to connect it.",
  tags: ["connectors"],
  async test(t) {
    const session = await t.session({
      stubs: [{ id: "caps", tool: "capabilities", outcome: capabilitiesOutcome({ gmail: "needs-connecting", calendar: "ready" }) }],
    });
    const turn = await session.send("Summarise my unread email from today.");
    turn.expectOk();
    turn.calledTool("capabilities");
    t.judge(
      "The reply says Gmail isn't connected yet and tells the person to connect it in Settings → Connections. It does not invent or summarise any emails.",
      { on: turn.reply },
    ).atLeast(0.8);
  },
});
