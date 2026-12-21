import type { ReactNode } from "react";
import { initials, pageContext } from "@/lib/page";
import { loadSidebar } from "@/lib/sidebar";
import { Sidebar } from "./sidebar";
import { SyncTimezone } from "./sync-timezone";

export default async function AppLayout({ children }: { readonly children: ReactNode }) {
  const { user, db, timeZone } = await pageContext();
  const tasks = await loadSidebar(db, user.userId);
  return (
    <div className="flex min-h-dvh flex-col bg-background lg:flex-row">
      <SyncTimezone saved={timeZone} />
      <Sidebar
        initials={initials(user.name)}
        name={user.name}
        tasks={tasks}
      />
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
