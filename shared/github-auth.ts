import { and, eq } from "drizzle-orm";
import type { ClaraAuth } from "./auth";
import type { Db } from "./db/client";
import { account } from "./db/schema";

export interface GitHubAccess {
  token: string;
  scopes: string[];
  /** Whether the grant covers cloning private repositories, pushing and opening PRs. */
  canWrite: boolean;
}

/**
 * The signed-in user's GitHub token from their linked GitHub account (Better Auth stores
 * it encrypted). Null when they haven't connected GitHub. Trusted runtime code only.
 */
export async function githubAccessFor(auth: ClaraAuth, db: Db, userId: string): Promise<GitHubAccess | null> {
  const [row] = await db
    .select({ id: account.id, scope: account.scope })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "github")));
  if (!row) return null;
  const result = await auth.api.getAccessToken({ body: { accountId: row.id, userId } });
  if (!result?.accessToken) return null;
  const scopes = (row.scope ?? "")
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return { token: result.accessToken, scopes, canWrite: scopes.includes("repo") };
}
