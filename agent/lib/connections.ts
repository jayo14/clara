import {
  CONNECTOR_IDS,
  CONNECTORS,
  type ConnectorId,
  connectorSetup,
  connectorToolTier,
  type SetupEnv,
} from "../../shared/connectors/catalog";

/*
 * Which connections a turn gets. Pure: the dynamic connection file feeds it the deployment's
 * setup and the user's Google grant (both memoised) and turns the plan into eve definitions.
 */

export type PlannedConnection =
  | { id: ConnectorId; mode: "vercel-connect"; connectorUid: string }
  | { id: ConnectorId; mode: "google" };

/**
 * Connectors behind Vercel Connect are always offered (eve asks the user to sign in on first use).
 * Google connectors are offered only when the user's linked Google grant covers them, so the model
 * never sees a connection it can't use; the capabilities tool tells it what to ask the user for.
 */
export function planConnections(env: SetupEnv, googleCovered: readonly ConnectorId[]): PlannedConnection[] {
  const out: PlannedConnection[] = [];
  for (const id of CONNECTOR_IDS) {
    const setup = connectorSetup(CONNECTORS[id], env);
    if (setup.mode === "vercel-connect") out.push({ id, mode: "vercel-connect", connectorUid: setup.connectorUid });
    else if (setup.mode === "google" && googleCovered.includes(id)) out.push({ id, mode: "google" });
  }
  return out;
}

/** Per-connection approval: anything that leaves the account waits for the user. */
export function connectorApproval({ toolName }: { toolName: string }): "user-approval" | "not-applicable" {
  return connectorToolTier(toolName) === "external" ? "user-approval" : "not-applicable";
}

/** The web user behind a turn, or undefined for callers that can't hold connector grants. */
export function connectorUserId(principal: { principalType?: string; authenticator?: string; principalId?: string } | null | undefined, webAuthenticator: string): string | undefined {
  return principal?.principalType === "user" && principal.authenticator === webAuthenticator ? principal.principalId : undefined;
}
