import { defineTool } from "eve/tools";
import { z } from "zod";
import { publishFromSandbox, sandboxPublishDeps } from "../lib/artifacts";

export default defineTool({
  description:
    "Deliver a finished file to the user. Reads the file from the workspace, checks it is a real DOCX, XLSX, PPTX, PDF, CSV, Markdown or text file, stores it privately and returns its inspection: headings, sheets, slides or pages, plus warnings to fix. Publishing again under the same name creates a new version. Only publish after the file is complete; fix any warnings and publish again.",
  inputSchema: z.object({
    path: z.string().min(1).max(500).describe("Workspace-relative path of the file, such as outputs/q3-report.docx."),
    name: z
      .string()
      .min(1)
      .max(120)
      .optional()
      .describe("File name to show the user, with its extension. Defaults to the file's own name."),
  }),
  async execute(input, ctx) {
    return publishFromSandbox(await sandboxPublishDeps(ctx), input);
  },
});
