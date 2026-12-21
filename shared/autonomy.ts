import { eq } from "drizzle-orm";
import type { Db } from "./db/client";
import { userSettings } from "./db/schema";

/**
 * The user's autonomy level (PRODUCT_SPEC §5). Levels only ever add approvals on top of Clara's
 * defaults; the policy itself is enforced in agent/lib/autonomy.ts.
 */

export const AUTONOMY_LEVELS = ["autonomous", "cautious", "supervised"] as const;
export type AutonomyLevel = (typeof AUTONOMY_LEVELS)[number];
export const DEFAULT_AUTONOMY: AutonomyLevel = "autonomous";

export const AUTONOMY_DESCRIPTIONS: Record<AutonomyLevel, { label: string; detail: string }> = {
  autonomous: {
    label: "Autonomous",
    detail: "Clara reads, writes files and runs commands in her sandbox on her own. She asks before anything that leaves Clara: pushing code, sending, posting or sharing.",
  },
  cautious: { label: "Cautious", detail: "As autonomous, but Clara also asks before running any command." },
  supervised: {
    label: "Supervised",
    detail: "Clara asks before every change: writing or editing files, cloning repositories, saving drafts in your accounts and running commands.",
  },
};

export function isAutonomyLevel(value: unknown): value is AutonomyLevel {
  return typeof value === "string" && (AUTONOMY_LEVELS as readonly string[]).includes(value);
}

export async function getAutonomy(db: Db, userId: string): Promise<AutonomyLevel> {
  const [row] = await db.select({ autonomy: userSettings.autonomy }).from(userSettings).where(eq(userSettings.userId, userId));
  return isAutonomyLevel(row?.autonomy) ? row.autonomy : DEFAULT_AUTONOMY;
}

export async function setAutonomy(db: Db, userId: string, level: AutonomyLevel): Promise<void> {
  if (!isAutonomyLevel(level)) throw new Error("Unknown autonomy level");
  await db
    .insert(userSettings)
    .values({ userId, autonomy: level })
    .onConflictDoUpdate({ target: userSettings.userId, set: { autonomy: level, updatedAt: new Date() } });
}
