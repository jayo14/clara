import Link from "next/link";
import { listProjects } from "@shared/projects";
import { listChats } from "@shared/chats";
import { relativeTime } from "@shared/time";
import { PageTitle, primaryClass } from "@/components/clara/ui";
import { pageContext } from "@/lib/page";
import { cn } from "@/lib/utils";
import { MoveChat } from "./move-chat";

export const metadata = { title: "Chats" };

export default async function ChatsPage() {
  const { user, db, timeZone, now } = await pageContext();
  const [chats, projects] = await Promise.all([listChats(db, user.userId, 200), listProjects(db, user.userId)]);
  return (
    <div className="mx-auto flex max-w-270 flex-col gap-5.5 px-5 py-8 sm:px-10 sm:py-12">
      <div className="flex flex-wrap items-center gap-4">
        <PageTitle className="flex-[1_1_200px]">Chats</PageTitle>
        <a className={cn(primaryClass, "px-5 py-2.75")} href="/">
          New task
        </a>
      </div>
      {chats.length === 0 ? (
        <p className="rounded-[24px] border bg-card px-5 py-8 text-center text-[14px] text-muted-foreground">No chats yet. Give Clara an objective to start one.</p>
      ) : (
        <ul className="overflow-hidden rounded-[24px] border bg-card text-[14px]">
          {chats.map((c) => (
            <li className="flex items-center gap-3 border-line-soft border-b pr-4 last:border-b-0" key={c.sessionId}>
              <Link className="flex min-w-0 flex-1 items-center justify-between gap-4 px-5 py-4 hover:underline" href={`/s/${encodeURIComponent(c.sessionId)}`}>
                <span className="truncate font-medium">{c.title}</span>
                <time className="flex-none text-[13px] text-muted-foreground" dateTime={c.updatedAt}>
                  {relativeTime(new Date(c.updatedAt), now, timeZone)}
                </time>
              </Link>
              {projects.length > 0 ? <MoveChat projectId={c.projectId} projects={projects} sessionId={c.sessionId} /> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
