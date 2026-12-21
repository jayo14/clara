import { defineWorkflowTool } from "eve/tools";
import { z } from "zod";
import { runOnDevice } from "../lib/local-run";

export default defineWorkflowTool({
  description:
    "Run one command the person allowed in a shared folder on their computer, such as their test suite. Pass it as argv (no shell, no pipes); it must match a command listed by local_devices. Runs for at most two minutes.",
  inputSchema: z.object({
    device: z.string().max(100).optional(),
    folder: z.string().min(1).max(64),
    argv: z.array(z.string().max(1000)).min(1).max(64),
    cwd: z.string().max(1024).default("."),
  }),
  async execute(input, ctx) {
    "use workflow";
    return runOnDevice(ctx, input.device, { op: "cmd.run", root: input.folder, argv: input.argv, cwd: input.cwd });
  },
});
