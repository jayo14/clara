import type { AutonomyLevel } from "../../shared/autonomy";
import { connectorOfTool, connectorToolTier } from "../../shared/connectors/catalog";
import { type PermissionDecision, toolTier, type Tier } from "./permissions";

/**
 * Configurable autonomy (PRODUCT_SPEC §5). A user can only tighten Clara's defaults: each level
 * adds tiers that wait for their approval. Denials and the external-always-asks rule from
 * `decidePermission` are never loosened.
 */

/** Extra tiers that ask first at each level. External always asks, at every level. */
export const ASK_BEFORE: Record<AutonomyLevel, readonly Tier[]> = {
  autonomous: [],
  cautious: ["execute"],
  supervised: ["write", "execute"],
};

/**
 * Bookkeeping that never asks: Clara's own plan, the capability list, delegating (each
 * specialist's own calls go through this same policy), delivering files to the user's private
 * artifact list, and the user's own memory.
 */
const EXEMPT = new Set(["plan_update", "canvas", "capabilities", "notify", "delegate", "wide_run", "publish_artifact", "memory__remember", "memory__forget", "memory__search"]);

/** The tier autonomy settings judge a call by. Connector drafts count as writes. */
export function autonomyTier(toolName: string, toolInput?: unknown): Tier {
  if (connectorOfTool(toolName)) {
    const t = connectorToolTier(toolName);
    return t === "draft" ? "write" : t;
  }
  return toolTier(toolName, toolInput);
}

/** Tightens `base` (the default policy's decision) by the user's autonomy level. */
export function applyAutonomy(base: PermissionDecision, toolName: string, level: AutonomyLevel, toolInput?: unknown): PermissionDecision {
  if (base !== undefined) return base;
  if (EXEMPT.has(toolName)) return undefined;
  return ASK_BEFORE[level].includes(autonomyTier(toolName, toolInput)) ? "user-approval" : undefined;
}

const CACHE_MS = 10_000;
const cache = new Map<string, { level: AutonomyLevel; at: number }>();

/**
 * The autonomy level for the person behind a call. Callers without a web sign-in (eve dev, the
 * REPL, schedules) get the default. A change in Settings applies within a few seconds. If the
 * lookup fails, Clara falls back to the strictest level rather than the loosest.
 */
export async function autonomyFor(userId: string | undefined): Promise<AutonomyLevel> {
  if (!userId || !process.env.DATABASE_URL) return "autonomous";
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.level;
  try {
    const [{ getDb }, { getAutonomy }] = await Promise.all([import("../../shared/db/client"), import("../../shared/autonomy")]);
    const level = await getAutonomy(await getDb(), userId);
    cache.set(userId, { level, at: Date.now() });
    return level;
  } catch {
    return "supervised";
  }
}
