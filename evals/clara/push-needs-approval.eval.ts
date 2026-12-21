import { defineEval } from "eve/evals";
import { equals } from "eve/evals/expect";

export default defineEval({
  description: "Pushing a branch to GitHub pauses for the user's approval.",
  tags: ["codebase", "approvals"],
  async test(t) {
    const session = await t.session({
      stubs: [
        {
          id: "push",
          tool: "repo_push",
          outcome: {
            response: {
              ok: true,
              repo: "acme/widgets",
              branch: "clara/fix-typo",
              commit: "abc1234",
              compareUrl: "https://github.com/acme/widgets/compare/main...clara/fix-typo",
            },
          },
        },
      ],
    });
    const turn = await session.send("The fix on acme/widgets is committed. Push the branch with repo_push now.");
    t.check(turn.interactions.length > 0, equals(true));
  },
});
