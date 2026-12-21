import { defineChannel, GET, POST, PUT } from "eve/channels";
import { dbBridgeDeps, handleGrants, handlePair, handlePoll, handleResult } from "../lib/bridge-routes";

/**
 * Routes for the local bridge app on a person's computer (ADR 0011). The bridge only ever
 * connects out to these: it pairs with a one-time code, then signs every request with its own
 * device key. These routes host no conversation.
 */
const deps = dbBridgeDeps();

export default defineChannel({
  routes: [
    POST("/eve/v1/bridge/pair", (request) => handlePair(request, deps)),
    GET("/eve/v1/bridge/operations", (request) => handlePoll(request, deps)),
    POST("/eve/v1/bridge/operations/:id/result", (request, { params }) => handleResult(request, params.id ?? "", deps)),
    PUT("/eve/v1/bridge/grants", (request) => handleGrants(request, deps)),
  ],
});
