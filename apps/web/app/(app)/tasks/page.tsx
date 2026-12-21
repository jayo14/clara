import Link from "next/link";
import { listTasks, matchesFilter, type Task, type TaskFilter } from "@shared/tasks";
import { relativeTime } from "@shared/time";
import { HatAvatar } from "@/components/clara/hat";
import { Chip, type ChipTone, PageTitle, pillClass, primaryClass } from "@/components/clara/ui";
import { pageContext } from "@/lib/page";
import { cn } from "@/lib/utils";
import { TaskSearch } from "./task-search";

export const metadata = { title: "Tasks" };

const FILTERS: readonly { id: TaskFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "waiting", label: "Waiting" },
  { id: "done", label: "Done" },
];

const STATUS: Record<NonNullable<Task["status"]>, { label: string; tone: ChipTone }> = {
  planning: { label: "Planning", tone: "sage" },
  executing: { label: "Executing", tone: "sage" },
  waiting: { label: "Waiting for approval", tone: "honey" },
  completed: { label: "Completed", tone: "linen" },
  failed: { label: "Failed · retry", tone: "rose" },
  stopped: { label: "Stopped", tone: "linen" },
};

export default async function TasksPage({ searchParams }: { readonly searchParams: Promise<{ readonly show?: string; readonly q?: string }> }) {
  const { user, db, timeZone, now } = await pageContext();
  const { show, q } = await searchParams;
  const search = typeof q === "string" ? q.trim().toLowerCase() : "";
  const filter = FILTERS.find((f) => f.id === show)?.id ?? "all";
  const tasks = (await listTasks(db, user.userId)).filter((t) => t.title.toLowerCase().includes(search));
  const shown = tasks.filter((t) => matchesFilter(t, filter));
  return (
    <div className="mx-auto flex max-w-270 flex-col gap-5.5 px-5 py-8 sm:px-10 sm:py-12">
      <div className="flex flex-wrap items-center gap-4">
        <PageTitle className="flex-[1_1_200px]">Tasks</PageTitle>
        <a className={cn(primaryClass, "px-5 py-2.75")} href="/">
          New task
        </a>
      </div>
      <TaskSearch filter={filter} initial={typeof q === "string" ? q : ""} />
      <nav aria-label="Show" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            aria-current={f.id === filter ? "true" : undefined}
            className={cn(pillClass, f.id === filter ? "border-primary bg-primary text-white" : "hover:border-primary")}
            href={{ pathname: "/tasks", query: { ...(f.id === "all" ? {} : { show: f.id }), ...(search ? { q } : {}) } }}
            key={f.id}
          >
            {f.label} · {tasks.filter((t) => matchesFilter(t, f.id)).length}
          </Link>
        ))}
      </nav>
      {shown.length === 0 ? (
        <p className="rounded-[24px] border bg-card px-5 py-8 text-center text-[14px] text-muted-foreground">
          {tasks.length === 0 && !search ? "No tasks yet. Give Clara an objective and it shows up here." : "Nothing here matches."}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-170 border-separate border-spacing-0 overflow-clip rounded-[24px] border bg-card text-[14px]">
            <thead>
              <tr className="text-left text-[12px] text-label">
                {[
                  ["Objective", "w-[38%]"],
                  ["Status", "w-[22%]"],
                  ["Hats worn", "w-[20%]"],
                  ["Updated", "w-[20%]"],
                ].map(([label, width]) => (
                  <th className={cn("border-line-soft border-b px-5 py-3.5 font-semibold", width)} key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((t, i) => {
                const status = t.status ? STATUS[t.status] : { label: "Completed", tone: "linen" as const };
                const last = i === shown.length - 1;
                const td = cn("border-line-soft px-5 py-4", !last && "border-b");
                return (
                  <tr key={t.sessionId}>
                    <th className={cn(td, "text-left font-medium")} scope="row">
                      <Link className="hover:underline" href={`/s/${encodeURIComponent(t.sessionId)}`}>
                        {t.title}
                      </Link>
                    </th>
                    <td className={td}>
                      <Chip tone={status.tone}>
                        {status.label}
                        {t.status === "executing" && t.progress !== null ? ` · ${t.progress}%` : ""}
                      </Chip>
                    </td>
                    <td className={td}>
                      <div className="flex">
                        {t.hats.slice(0, 4).map((hat, n) => (
                          <span className={cn("inline-block", n > 0 && "-ml-2")} key={hat}>
                            <HatAvatar hat={hat} size={30} />
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className={cn(td, "text-muted-foreground")}>{relativeTime(t.updatedAt, now, timeZone)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
