import { defineTool } from "eve/tools";
import { z } from "zod";
import { CONNECTORS } from "../../shared/connectors/catalog";
import { describeCapabilities } from "../lib/capabilities";
import { connectorUserId } from "../lib/connections";
import { WEB_AUTHENTICATOR } from "../lib/web-auth";

export default defineTool({
  description:
    "List what Clara can do for this person right now: connected services (Gmail, Drive, Calendar, Notion, Slack, GitHub) and their status, specialists, and file types she delivers. Use it before saying a service is or isn't available, and to tell the person exactly what to connect.",
  inputSchema: z.object({}),
  async execute(_input, ctx) {
    const userId = connectorUserId(ctx.session.auth.current, WEB_AUTHENTICATOR);
    const env: Record<string, string | undefined> = {
      GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    };
    for (const c of Object.values(CONNECTORS)) env[c.connectEnv] = process.env[c.connectEnv];
    let googleCovered: Awaited<ReturnType<typeof import("../../shared/connectors/google").googleConnectorsFor>> = [];
    let githubConnected = false;
    if (userId && process.env.DATABASE_URL) {
      const [{ getDb }, { googleConnectorsFor }, { githubConnection }] = await Promise.all([
        import("../../shared/db/client"),
        import("../../shared/connectors/google"),
        import("../../shared/github-auth"),
      ]);
      const db = await getDb();
      [googleCovered, githubConnected] = await Promise.all([
        googleConnectorsFor(db, userId),
        githubConnection(db, userId).then((g) => g.connected),
      ]);
    }
    return describeCapabilities({ env, signedIn: userId !== undefined, googleCovered, githubConnected });
  },
});
