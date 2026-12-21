import { defineMemory } from "eve/memory";
import { claraMemory, memoryScopeFor } from "../lib/memory";

/**
 * Long-term memory for the signed-in web user (ADR 0010): their preferences, facts and
 * assumptions, plus their project's instructions and project memory. Stored in Clara's
 * Postgres, one partition per user; callers without a web sign-in get no memory.
 */
export default defineMemory({
  description: "Clara's long-term memory of this user.",
  // One store per database, not per deployment: the user's memory follows them across redeploys.
  namespace: "clara-memory-v1",
  provider: claraMemory(),
  scope: (ctx) => memoryScopeFor(ctx.session.auth.current),
});
