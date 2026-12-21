import type { AuthFn } from "eve/channels/auth";
import type { ClaraAuth } from "../../shared/auth";
import { WEB_AUTHENTICATOR } from "./principal";

/**
 * eve channel auth for the Clara web app: accepts the Better Auth session cookie and maps
 * the signed-in person to a `user` principal, so per-user API keys and session ownership
 * apply. Returns null (skip) when there is no valid session.
 */
export { WEB_AUTHENTICATOR };

export function webSessionAuth(getAuth: () => Promise<ClaraAuth>): AuthFn<Request> {
  return async (request) => {
    // Only cookie-bearing browser requests; bearer callers fall through to vercelOidc().
    if (!request.headers.get("cookie")) return null;
    const { signedInUser } = await import("../../shared/auth");
    const user = await signedInUser(await getAuth(), request.headers);
    if (!user) return null;
    return {
      authenticator: WEB_AUTHENTICATOR,
      principalId: user.userId,
      principalType: "user",
      attributes: { email: user.email, name: user.name },
    };
  };
}

let cached: Promise<ClaraAuth> | undefined;

/** The process-wide auth instance for the agent runtime (no Next.js plugins). */
export function agentAuth(): Promise<ClaraAuth> {
  cached ??= (async () => {
    const [{ createAuth, authEnvFromProcess }, { getDb }] = await Promise.all([
      import("../../shared/auth"),
      import("../../shared/db/client"),
    ]);
    return createAuth(await getDb(), authEnvFromProcess());
  })();
  cached.catch(() => {
    cached = undefined;
  });
  return cached;
}
