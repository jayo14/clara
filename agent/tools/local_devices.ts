import { defineTool } from "eve/tools";
import { z } from "zod";
import { connectorUserId } from "../lib/connections";
import { devicesForModel } from "../lib/local-bridge";
import { WEB_AUTHENTICATOR } from "../lib/web-auth";

export default defineTool({
  description:
    "List the person's paired computers (the Clara bridge), whether each is connected, and the folders and commands they have shared. Check this before any local_* tool, and to tell the person what to share.",
  inputSchema: z.object({}),
  async execute(_input, ctx) {
    const ownerId = connectorUserId(ctx.session.auth.current, WEB_AUTHENTICATOR);
    if (!ownerId || !process.env.DATABASE_URL) return { devices: [], note: "Local work needs a signed-in web user." };
    const [{ getDb }, { listDevices }] = await Promise.all([import("../../shared/db/client"), import("../../shared/bridge/store")]);
    const devices = devicesForModel(await listDevices(await getDb(), ownerId), Date.now());
    return devices.length > 0
      ? { devices }
      : { devices, note: "No computer is paired. The person pairs one in Settings → Devices and runs `clara-bridge start` on it." };
  },
});
