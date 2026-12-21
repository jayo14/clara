import { defineWorkflowTool } from "eve/tools";
import { z } from "zod";
import { runOnDevice } from "../lib/local-run";

export default defineWorkflowTool({
  description:
    "Read files in a folder the person shared from their own computer: list a directory, read a file (returns its sha256, needed to replace it with local_write), or search text. Paths are relative to the shared folder. Files with credentials are never shared.",
  inputSchema: z.object({
    device: z.string().max(100).optional().describe("Device id or name; omit when only one computer is paired."),
    folder: z.string().min(1).max(64).describe("The shared folder's name from local_devices."),
    action: z.enum(["list", "read", "search"]),
    path: z.string().max(1024).default("."),
    query: z.string().max(200).optional().describe("Text to find, for search."),
  }),
  async execute(input, ctx) {
    "use workflow";
    if (input.action === "search" && !input.query) return { ok: false, error: "Pass query to search." };
    const operation =
      input.action === "list"
        ? { op: "fs.list" as const, root: input.folder, path: input.path }
        : input.action === "read"
          ? { op: "fs.read" as const, root: input.folder, path: input.path, maxBytes: 200_000 }
          : { op: "fs.search" as const, root: input.folder, path: input.path, query: input.query ?? "" };
    return runOnDevice(ctx, input.device, operation);
  },
});
