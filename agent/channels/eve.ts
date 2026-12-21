import { eveChannel, type EveAuthFn } from "eve/channels/eve";
import { localDev, vercelOidc } from "eve/channels/auth";
import { agentAuth, webSessionAuth } from "../lib/web-auth";

const local = localDev();

/** Local development only (localDev() rejects production traffic): lets `eve eval` stub tools. */
const localDevWithEvalStubs: EveAuthFn = async (request) => {
  const caller = await local(request);
  return caller ? { ...caller, allowToolStubs: true } : null;
};

export default eveChannel({
  auth: [
    // Signed-in people from the Clara web app (Better Auth session cookie). ADR 0006.
    webSessionAuth(agentAuth),
    // Lets the eve TUI and your Vercel deployments reach the deployed agent.
    vercelOidc(),
    // Open on localhost for `eve dev`, the REPL and local evals; ignored in production.
    localDevWithEvalStubs,
  ],
});
