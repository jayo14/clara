import Link from "next/link";
import { getDb } from "@shared/db/client";
import { listProjects } from "@shared/projects";
import { requireUser } from "@/lib/server";
import { ProjectForm } from "./project-form";

export const metadata = { title: "Projects" };

export default async function ProjectsPage() {
  const user = await requireUser();
  const projects = await listProjects(await getDb(), user.userId);
  return (
    <div className="mx-auto flex max-w-190 flex-col gap-7 px-5 py-8 sm:px-10 sm:py-12">
      <div className="space-y-2">
        <h1 className="font-serif text-[40px]">Projects</h1>
        <p className="text-muted-foreground text-sm">
          Group related chats. Every chat in a project gets its instructions and what Clara has learned about the
          project, so you don't repeat yourself.
        </p>
      </div>
      {projects.length > 0 ? (
        <ul className="divide-y divide-line-soft overflow-hidden rounded-[22px] border bg-card">
          {projects.map((p) => (
            <li key={p.id}>
              <Link className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-panel" href={`/projects/${encodeURIComponent(p.id)}`}>
                <span className="truncate font-medium">{p.name}</span>
                <time className="shrink-0 text-muted-foreground text-xs" dateTime={p.updatedAt}>
                  {new Date(p.updatedAt).toLocaleDateString()}
                </time>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <section className="space-y-3">
        <h2 className="font-medium">New project</h2>
        <ProjectForm />
      </section>
    </div>
  );
}
