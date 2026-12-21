import Link from "next/link";
import { getDb } from "../../../../shared/db/client";
import { listProjects } from "../../../../shared/projects";
import { AppNav } from "@/app/_components/app-nav";
import { requireUser } from "@/lib/server";
import { ProjectForm } from "./project-form";

export const metadata = { title: "Projects · Clara" };

export default async function ProjectsPage() {
  const user = await requireUser();
  const projects = await listProjects(await getDb(), user.userId);
  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 px-4 pt-20 pb-10">
      <AppNav />
      <div className="space-y-2">
        <h1 className="font-semibold text-2xl">Projects</h1>
        <p className="text-muted-foreground text-sm">
          Group related chats. Every chat in a project gets its instructions and what Clara has learned about the
          project, so you don't repeat yourself.
        </p>
      </div>
      {projects.length > 0 ? (
        <ul className="divide-y rounded-lg border">
          {projects.map((p) => (
            <li key={p.id}>
              <Link className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-accent" href={`/projects/${encodeURIComponent(p.id)}`}>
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
    </main>
  );
}
