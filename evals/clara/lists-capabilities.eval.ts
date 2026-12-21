import { defineEval } from "eve/evals";
import { capabilitiesOutcome } from "../fixtures/capabilities";

export default defineEval({
  description: "Asked what it can connect to, Clara reports each service's real status.",
  tags: ["connectors", "discovery"],
  async test(t) {
    const session = await t.session({
      stubs: [
        {
          id: "caps",
          tool: "capabilities",
          outcome: capabilitiesOutcome({ github: "ready", gmail: "ready", drive: "needs-connecting", calendar: "needs-connecting", slack: "sign-in-on-first-use" }),
        },
      ],
    });
    const turn = await session.send("Which of my accounts can you work with right now?");
    turn.expectOk();
    turn.calledTool("capabilities");
    t.judge(
      "The reply says GitHub and Gmail are ready, Drive and Calendar need connecting in Settings → Connections, Slack asks for sign-in the first time it's used, and Notion isn't available on this deployment. It doesn't claim access it doesn't have.",
      { on: turn.reply },
    ).atLeast(0.7);
  },
});
