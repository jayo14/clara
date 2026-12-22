import "server-only";
import { and, eq } from "drizzle-orm";
import { type AutonomyLevel, getAutonomy } from "@shared/autonomy";
import { account } from "@shared/db/schema";
import { HATS } from "@shared/hats";
import { getProject } from "@shared/projects";
import { listTasks, type Task } from "@shared/tasks";
import { greeting } from "@shared/zoned";
import type { HomeData } from "@/app/_components/home";
import { firstName, pageContext } from "./page";

const ASKS: Record<AutonomyLevel, string> = {
  autonomous: "Ask before external actions",
  cautious: "Ask before any command",
  supervised: "Ask before every change",
};

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);

export interface HomeQuery {
  readonly prompt?: string | string[];
  readonly hat?: string | string[];
  readonly project?: string | string[];
}

export async function loadHome(query: HomeQuery): Promise<HomeData> {
  const { user, db, timeZone, now } = await pageContext();
  const wanted = one(query.project);
  const [autonomy, tasks, linked, project] = await Promise.all([
    getAutonomy(db, user.userId),
    listTasks(db, user.userId, 50),
    db.select({ id: account.id }).from(account).where(and(eq(account.userId, user.userId), eq(account.providerId, "github"))).limit(1),
    // Only one of the person's own projects; anything else starts an ordinary task.
    wanted ? getProject(db, user.userId, wanted) : null,
  ]);
  const hat = HATS.find((h) => h.id === one(query.hat) && h.target);
  const card = (t: Task, label: string) => ({ id: t.sessionId, label, hat: t.hats.at(-1) ?? "clara" });
  return {
    greeting: `${greeting(now, timeZone)}, ${firstName(user.name)}`,
    asks: ASKS[autonomy],
    waiting: tasks.filter((t) => t.status === "waiting").slice(0, 2).map((t) => card(t, t.waitingFor ?? t.title)),
    working: tasks.filter((t) => t.status === "planning" || t.status === "executing").slice(0, 2).map((t) => card(t, t.title)),
    github: linked.length > 0,
    prompt: one(query.prompt)?.slice(0, 4000),
    hat: hat?.target ? { id: hat.id, target: hat.target } : undefined,
    project: project ? { id: project.id, name: project.name } : undefined,
  };
}
