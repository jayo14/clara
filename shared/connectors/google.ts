import { and, eq } from "drizzle-orm";
import type { ClaraAuth } from "../auth";
import type { Db } from "../db/client";
import { account } from "../db/schema";
import { CONNECTOR_IDS, CONNECTORS, type ConnectorId, scopesCover } from "./catalog";

/*
 * The user's linked Google account, for the Gmail, Drive and Calendar connectors. Better Auth
 * keeps the tokens encrypted and refreshes them; this module only reads scopes and hands a
 * fresh access token to trusted runtime code.
 */

export function parseScopes(raw: string | null | undefined): string[] {
  return (raw ?? "")
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function googleAccount(db: Db, userId: string) {
  const [row] = await db
    .select({ id: account.id, scope: account.scope, createdAt: account.createdAt, updatedAt: account.updatedAt })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "google")));
  return row;
}

/** Which Google connectors the user's grant covers. */
export async function googleConnectorsFor(db: Db, userId: string): Promise<ConnectorId[]> {
  const row = await googleAccount(db, userId);
  if (!row) return [];
  const scopes = parseScopes(row.scope);
  return CONNECTOR_IDS.filter((id) => scopesCover(scopes, CONNECTORS[id]));
}

/** A current Google access token for the user, refreshed if needed, or null without a grant. */
export async function googleAccessToken(auth: ClaraAuth, db: Db, userId: string): Promise<{ token: string; expiresAt?: number } | null> {
  const row = await googleAccount(db, userId);
  if (!row) return null;
  const result = await auth.api.getAccessToken({ body: { accountId: row.id, userId } });
  if (!result?.accessToken) return null;
  const expiresAt = result.accessTokenExpiresAt ? new Date(result.accessTokenExpiresAt).getTime() : undefined;
  return expiresAt ? { token: result.accessToken, expiresAt } : { token: result.accessToken };
}

export interface GoogleLink {
  linked: boolean;
  connectors: ConnectorId[];
  linkedAt: string | null;
}

/** What Settings → Connections shows. Metadata only. */
export async function googleLink(db: Db, userId: string): Promise<GoogleLink> {
  const row = await googleAccount(db, userId);
  if (!row) return { linked: false, connectors: [], linkedAt: null };
  const scopes = parseScopes(row.scope);
  return {
    linked: true,
    connectors: CONNECTOR_IDS.filter((id) => scopesCover(scopes, CONNECTORS[id])),
    linkedAt: row.createdAt.toISOString(),
  };
}
