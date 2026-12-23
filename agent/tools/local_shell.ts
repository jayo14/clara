import { defineWorkflowTool } from "eve/tools";
import { z } from "zod";
import { runOnDevice } from "../lib/local-run";

export default defineWorkflowTool({
  description:
    "Run a command line on the user's own computer, in a folder they shared with a shell. Use it to organise files, convert media, or run tools they have installed. The user approves each command that does more than list things, so send one clear command and say why first. It runs for at most two minutes, without input. On Windows it is PowerShell, elsewhere sh.",
  inputSchema: z.object({
    device: z.string().max(100).optional(),
    folder: z.string().min(1).max(64),
    command: z.string().min(1).max(4000),
    cwd: z.string().max(1024).default("."),
  }),
  async execute(input, ctx) {
    "use workflow";
    return runOnDevice(ctx, input.device, { op: "cmd.shell", root: input.folder, command: input.command, cwd: input.cwd });
  },
});
