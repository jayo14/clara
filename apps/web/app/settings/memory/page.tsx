import { getDb } from "../../../../../shared/db/client";
import { listMemories } from "../../../../../shared/memory/store";
import { listProjects } from "../../../../../shared/projects";
import { AppNav } from "@/app/_components/app-nav";
import { requireUser } from "@/lib/server";
import { type MemoryRow, MemoryManager } from "./memory-manager";

export const metadata = { title: "Memory · Clara" };

export default async function MemoryPage() {
  const user = await requireUser();
  const db = await getDb();
  const [items, projects] = await Promise.all([listMemories(db, user.userId), listProjects(db, user.userId)]);
  const projectName = new Map(projects.map((p) => [p.id, p.name]));
  const rows: MemoryRow[] = items.map((m) => ({
    id: m.id,
    kind: m.kind,
    content: m.content,
    source: m.source,
    project: m.projectId ? (projectName.get(m.projectId) ?? "a project") : null,
    fromChat: m.sourceSessionId,
    updatedAt: m.updatedAt.toISOString(),
  }));
  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 px-4 pt-20 pb-10">
      <AppNav />
      <div className="space-y-2">
        <h1 className="font-semibold text-2xl">Memory</h1>
        <p className="text-muted-foreground text-sm">
          What Clara remembers about you between chats. She saves short preferences and facts when you tell her
          something lasting, marks her own guesses as assumptions, and never stores passwords, keys, codes or payment
          details. Only you can see this. Ask her in a chat to forget something, or remove it here.
        </p>
      </div>
      <MemoryManager rows={rows} />
    </main>
  );
}
