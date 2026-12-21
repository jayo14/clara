import { defineWorkflowTool } from "eve/tools";
import { z } from "zod";
import { runOnDevice } from "../lib/local-run";

export default defineWorkflowTool({
  description:
    "Create or replace a file in a folder the person shared with write access. To replace an existing file, pass the sha256 local_files returned when you read it; if the person changed it since, the write is refused so their work is never overwritten. Read it again and merge.",
  inputSchema: z.object({
    device: z.string().max(100).optional(),
    folder: z.string().min(1).max(64),
    path: z.string().min(1).max(1024),
    content: z.string().max(1_000_000),
    expectedSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  }),
  async execute(input, ctx) {
    "use workflow";
    return runOnDevice(ctx, input.device, { op: "fs.write", root: input.folder, path: input.path, content: input.content, expectedSha256: input.expectedSha256 });
  },
});
