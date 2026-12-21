import { defineChannel, POST } from "eve/channels";
import { dbComputerDeps, handleComputer } from "../lib/computer-routes";
import { dbRunDeps, handleSignal } from "../lib/run-routes";

/**
 * Lets the signed-in person pause, stop or write to agents that are already working, and take over
 * Clara's browser, from the web client. The routes host no conversation: they wake the call that is
 * waiting.
 */
const runs = dbRunDeps();
const computer = dbComputerDeps(runs.user);

export default defineChannel({
  routes: [
    POST("/eve/v1/runs/:sessionId/computer", (request, { params }) => handleComputer(request, params.sessionId ?? "", computer)),
    POST("/eve/v1/runs/:sessionId/calls/:callId", (request, { params }) => handleSignal(request, params.sessionId ?? "", params.callId ?? "", runs)),
  ],
});
