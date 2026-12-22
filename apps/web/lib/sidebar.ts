import "server-only";
import type { Db } from "@shared/db/client";
import { listTasks, matchesFilter } from "@shared/tasks";

export interface SidebarTasks {
  /** Tasks that are working or waiting. */
  open: number;
  recents: { id: string; title: string }[];
}

export async function loadSidebar(db: Db, userId: string): Promise<SidebarTasks> {
  const tasks = await listTasks(db, userId, 50);
  return {
    open: tasks.filter((t) => t.status !== null && !matchesFilter(t, "done")).length,
    recents: tasks.slice(0, 4).map((t) => ({ id: t.sessionId, title: t.title })),
  };
}
