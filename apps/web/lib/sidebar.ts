import "server-only";
import type { Db } from "@shared/db/client";
import { listNotifications, unreadCount } from "@shared/notifications";
import { listTasks, matchesFilter } from "@shared/tasks";

export interface SidebarTasks {
  /** Tasks that are working or waiting. */
  open: number;
  /** Notifications the person hasn't seen, and the newest of them. */
  unread: number;
  newest: { id: string; title: string; sessionId: string | null } | null;
  recents: { id: string; title: string }[];
}

export async function loadSidebar(db: Db, userId: string): Promise<SidebarTasks> {
  const [tasks, unread, [newest]] = await Promise.all([listTasks(db, userId, 50), unreadCount(db, userId), listNotifications(db, userId, 1)]);
  return {
    open: tasks.filter((t) => t.status !== null && !matchesFilter(t, "done")).length,
    unread,
    newest: newest && !newest.readAt ? { id: newest.id, title: newest.title, sessionId: newest.sessionId } : null,
    recents: tasks.slice(0, 4).map((t) => ({ id: t.sessionId, title: t.title })),
  };
}
