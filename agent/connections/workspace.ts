import { ConnectionAuthorizationFailedError, defineDynamic, defineMcpClientConnection } from "eve/connections";
import { CONNECTORS } from "../../shared/connectors/catalog";
import { connectorApproval, connectorUserId, planConnections } from "../lib/connections";
import { WEB_AUTHENTICATOR } from "../lib/web-auth";

/**
 * Clara's connectors (ADR 0009): Gmail, Drive and Calendar on the user's linked Google account,
 * Notion and Slack through Vercel Connect. Tools are found with eve__search and every call that
 * leaves the account needs approval. Credentials never reach the model.
 */
export default defineDynamic(async (ctx) => {
  const userId = connectorUserId(ctx.session.auth.current, WEB_AUTHENTICATOR);
  const env = {
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    ...Object.fromEntries(Object.values(CONNECTORS).map((c) => [c.connectEnv, process.env[c.connectEnv]])),
  };
  // One grant lookup per turn: a person who connects Google mid-chat gets it on their next message.
  const covered = userId
    ? await ctx.memo(["google-grant", userId, ctx.turn?.id ?? null], async () => {
        if (!env.GOOGLE_CLIENT_ID || !process.env.DATABASE_URL) return [];
        const [{ getDb }, { googleConnectorsFor }] = await Promise.all([
          import("../../shared/db/client"),
          import("../../shared/connectors/google"),
        ]);
        return googleConnectorsFor(await getDb(), userId);
      })
    : [];
  const plan = planConnections(env, covered);
  if (plan.length === 0) return null;

  const { connect } = await import("@vercel/connect/eve");
  return Object.fromEntries(
    plan.map((p) => {
      const c = CONNECTORS[p.id];
      const auth =
        p.mode === "vercel-connect"
          ? connect(p.connectorUid)
          : {
              principalType: "user" as const,
              getToken: async ({ principal }: { principal: { type: string; id?: string } }) => {
                const [{ getDb }, { googleAccessToken }, { agentAuth }] = await Promise.all([
                  import("../../shared/db/client"),
                  import("../../shared/connectors/google"),
                  import("../lib/web-auth"),
                ]);
                const token = principal.type === "user" && principal.id ? await googleAccessToken(await agentAuth(), await getDb(), principal.id) : null;
                if (!token) {
                  throw new ConnectionAuthorizationFailedError(p.id, { reason: "google_not_connected", retryable: false });
                }
                return token;
              },
            };
      return [
        p.id,
        defineMcpClientConnection({
          url: c.mcpUrl,
          description: c.description,
          instanceKey: p.mode === "vercel-connect" ? `connect:${p.connectorUid}` : `google:${p.id}`,
          auth,
          approval: connectorApproval,
        }),
      ];
    }),
  );
});
