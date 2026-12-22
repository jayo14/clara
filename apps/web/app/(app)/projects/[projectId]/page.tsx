import Link from "next/link";
import { notFound } from "next/navigation";
import { listChats } from "@shared/chats";
import { getDb } from "@shared/db/client";
import { getProject } from "@shared/projects";
import { requireUser } from "@/lib/server";
import { ProjectForm } from "../project-form";

export const metadata = { title: "Project" };

export default async function ProjectPage({ params }: { readonly params: Promise<{ readonly projectId: string }> }) {
  const user = await requireUser();
  const { projectId } = await params;
  const db = await getDb();
  const project = await getProject(db, user.userId, projectId);
  if (!project) notFound();
  const chats = await listChats(db, user.userId, 100, project.id);
  return (
    <div className="mx-auto flex max-w-190 flex-col gap-7 px-5 py-8 sm:px-10 sm:py-12">
      <div className="flex items-center justify-between gap-4">
        <h1 className="truncate font-serif text-[40px]">{project.name}</h1>
        <Link className="shrink-0 text-sm underline underline-offset-4" href={`/?project=${encodeURIComponent(project.id)}`}>
          New chat in project
        </Link>
      </div>
      <section className="space-y-2">
        <h2 className="font-medium">Chats</h2>
        {chats.length === 0 ? (
          <p className="text-muted-foreground text-sm">No chats yet. Start one, or move a chat here from your chat list.</p>
        ) : (
          <ul className="divide-y divide-line-soft overflow-hidden rounded-[22px] border bg-card">
            {chats.map((c) => (
              <li key={c.sessionId}>
                <Link className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-panel" href={`/s/${encodeURIComponent(c.sessionId)}`}>
                  <span className="truncate">{c.title}</span>
                  <time className="shrink-0 text-muted-foreground text-xs" dateTime={c.updatedAt}>
                    {new Date(c.updatedAt).toLocaleDateString()}
                  </time>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-3">
        <h2 className="font-medium">Settings</h2>
        <ProjectForm project={project} />
      </section>
    </div>
  );
}
