import { and, desc, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { connectionSetting, connectorRequest } from "../db/schema";
import { type RepoRef, parseRepo } from "../github";

/**
 * What a person allows Clara to do with GitHub beyond the grant itself. Pushing and opening pull
 * requests always ask (agent/lib/permissions.ts); only commenting on issues can be let through.
 */

export interface GitHubSettings {
  repoScope: "all" | "selected";
  repos: string[];
  askBeforeComment: boolean;
}

export const DEFAULT_GITHUB_SETTINGS: GitHubSettings = { repoScope: "all", repos: [], askBeforeComment: true };
const MAX_REPOS = 200;

export async function getGitHubSettings(db: Db, ownerId: string): Promise<GitHubSettings | null> {
  const [row] = await db
    .select()
    .from(connectionSetting)
    .where(and(eq(connectionSetting.ownerId, ownerId), eq(connectionSetting.connector, "github")));
  return row ? { repoScope: row.repoScope, repos: row.repos, askBeforeComment: row.askBefore.includes("comment") } : null;
}

export async function saveGitHubSettings(db: Db, ownerId: string, settings: GitHubSettings): Promise<void> {
  const repos = [...new Set(settings.repos.flatMap((r) => (parseRepo(r) ? [r.trim()] : [])))].slice(0, MAX_REPOS);
  const values = {
    repoScope: settings.repoScope === "all" ? ("all" as const) : ("selected" as const),
    repos,
    askBefore: ["push", "pull-request", ...(settings.askBeforeComment ? ["comment"] : [])],
  };
  await db
    .insert(connectionSetting)
    .values({ ownerId, connector: "github", ...values })
    .onConflictDoUpdate({ target: [connectionSetting.ownerId, connectionSetting.connector], set: { ...values, updatedAt: new Date() } });
}

/** Whether a repository is one the person lets Clara work in. GitHub names ignore case. */
export function repoAllowed(settings: GitHubSettings, ref: RepoRef): boolean {
  if (settings.repoScope === "all") return true;
  const name = `${ref.owner}/${ref.repo}`.toLowerCase();
  return settings.repos.some((r) => r.toLowerCase() === name);
}

export async function requestConnector(db: Db, ownerId: string, name: string): Promise<void> {
  const clean = name.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!clean) throw new Error("Name the app you want.");
  await db.insert(connectorRequest).values({ ownerId, name: clean }).onConflictDoNothing();
}

export async function requestedConnectors(db: Db, ownerId: string): Promise<string[]> {
  const rows = await db.select().from(connectorRequest).where(eq(connectorRequest.ownerId, ownerId)).orderBy(desc(connectorRequest.createdAt));
  return rows.map((r) => r.name);
}
