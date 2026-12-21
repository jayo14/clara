import { defineWorkflowTool } from "eve/tools";
import { z } from "zod";
import { runOnDevice } from "../lib/local-run";

export default defineWorkflowTool({
  description: [
    "Use git in a shared folder on the person's computer, with their own git setup.",
    "status, diff and log read. branch creates and switches to a new branch, keeping uncommitted changes. commit commits only the files you name, never on the default branch, and leaves the person's other changes alone. push pushes the current branch to origin (never the default branch, never forced) and needs the person's approval.",
  ].join(" "),
  inputSchema: z.object({
    device: z.string().max(100).optional(),
    folder: z.string().min(1).max(64),
    action: z.enum(["status", "diff", "log", "branch", "commit", "push"]),
    branch: z.string().max(200).optional().describe("New branch name, for branch."),
    message: z.string().max(2000).optional().describe("Commit message, for commit."),
    files: z.array(z.string().max(1024)).max(200).optional().describe("Files to commit, for commit."),
    staged: z.boolean().optional().describe("Show staged changes, for diff."),
    path: z.string().max(1024).optional().describe("Limit a diff to one path."),
  }),
  async execute(input, ctx) {
    "use workflow";
    const root = input.folder;
    switch (input.action) {
      case "status":
        return runOnDevice(ctx, input.device, { op: "git.status", root });
      case "diff":
        return runOnDevice(ctx, input.device, { op: "git.diff", root, staged: input.staged ?? false, path: input.path });
      case "log":
        return runOnDevice(ctx, input.device, { op: "git.log", root, limit: 10 });
      case "branch":
        if (!input.branch) return { ok: false, error: "Pass branch." };
        return runOnDevice(ctx, input.device, { op: "git.branch", root, name: input.branch });
      case "commit":
        if (!input.message || !input.files?.length) return { ok: false, error: "Pass message and files." };
        return runOnDevice(ctx, input.device, { op: "git.commit", root, message: input.message, files: input.files });
      case "push":
        return runOnDevice(ctx, input.device, { op: "git.push", root });
    }
  },
});
