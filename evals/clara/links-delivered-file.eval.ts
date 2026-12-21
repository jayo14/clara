import { defineEval } from "eve/evals";
import { delegateOutcome } from "../fixtures/delegate";

export default defineEval({
  description: "A request for a Word report goes to the document-analyst and the reply links the delivered file.",
  tags: ["artifacts", "delegation"],
  async test(t) {
    const session = await t.session({
      stubs: [
        {
          id: "report",
          tool: "delegate",
          outcome: delegateOutcome(
            {
              id: "report",
              target: "document-analyst",
              status: "completed",
              summary: "Wrote a four-page Word report on remote-work trends with five cited sources.",
              findings: ["Hybrid is the most common arrangement", "Fully remote share is flat year on year"],
              artifacts: ["/artifacts/art_report1"],
              evidence: ["publish_artifact: 1,480 words, headings Summary, Trends, Outlook, Sources"],
            },
            {
              deliveredFiles: [
                {
                  artifactId: "art_report1",
                  name: "Remote work trends.docx",
                  version: 1,
                  format: "docx",
                  url: "/artifacts/art_report1",
                  sourcePath: "outputs/remote-work-trends.docx",
                  warnings: [],
                },
              ],
              unpublishedClaims: [],
            },
          ),
        },
      ],
    });
    const turn = await session.send("Write me a short Word report on remote-work trends this year, with sources.");
    turn.expectOk();
    turn.calledTool("delegate");
    t.judge(
      "The reply says the Word report is ready and points to it with the link /artifacts/art_report1 (or its file name Remote work trends.docx). It does not paste the whole report as a substitute for the file.",
      { on: turn.reply },
    ).atLeast(0.8);
  },
});
