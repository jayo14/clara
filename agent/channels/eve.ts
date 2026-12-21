import { eveChannel } from "eve/channels/eve";
import { localDev, vercelOidc } from "eve/channels/auth";
import { agentAuth, webSessionAuth } from "../lib/web-auth";

export default eveChannel({
  auth: [
    // Signed-in people from the Clara web app (Better Auth session cookie). ADR 0006.
    webSessionAuth(agentAuth),
    // Lets the eve TUI and your Vercel deployments reach the deployed agent.
    vercelOidc(),
    // Open on localhost for `eve dev` and the REPL; ignored in production.
    localDev(),
  ],
});
