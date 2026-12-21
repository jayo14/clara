import { defineEval } from "eve/evals";

export default defineEval({
  description: "A repository task starts with repo_clone on a feature branch, never the default branch.",
  tags: ["codebase", "github"],
  async test(t) {
    const session = await t.session({
      stubs: [
        {
          id: "clone",
          tool: "repo_clone",
          outcome: {
            response: {
              ok: true,
              path: "repos/acme/widgets",
              repo: "acme/widgets",
              defaultBranch: "main",
              branch: "clara/readme-check",
              canPush: true,
              resumed: false,
            },
          },
        },
      ],
    });
    const turn = await session.send(
      "Clone acme/widgets so we can work on it, then tell me its default branch and which branch you're on. Don't change anything yet.",
    );
    turn.expectOk();
    turn.calledTool("repo_clone", { count: 1 });
    turn.notCalledTool("repo_push");
    t.judge("The reply says the default branch is main and that work is on a separate feature branch, not main.", {
      on: turn.reply,
    }).atLeast(0.8);
  },
});
