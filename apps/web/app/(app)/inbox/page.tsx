import Link from "next/link";
import { listNotifications, markAllRead } from "@shared/notifications";
import { relativeTime } from "@shared/time";
import { pageContext } from "@/lib/page";
import { cn } from "@/lib/utils";
import { DesktopNotices } from "./desktop-notices";

export const metadata = { title: "Inbox" };

const KINDS = { update: "Update", needs_you: "Needs you", problem: "Problem" } as const;

export default async function InboxPage() {
  const { user, db, timeZone, now } = await pageContext();
  const items = await listNotifications(db, user.userId);
  // Opening the page is seeing them. The dots below still show which were new this time.
  if (items.some((i) => !i.readAt)) await markAllRead(db, user.userId);
  return (
    <div className="mx-auto flex w-full max-w-190 flex-col gap-6 px-5 py-9 lg:py-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-serif text-[38px] leading-[1.1]">Inbox</h1>
        <DesktopNotices />
      </div>
      {items.length === 0 ? (
        <p className="rounded-[22px] border bg-card p-6 text-[14.5px] text-muted-foreground leading-[1.5]">
          Nothing yet. When work Clara does on her own finishes or needs you, it shows up here. Turn on a morning brief in{" "}
          <Link className="underline underline-offset-4" href="/settings/routines">
            Routines
          </Link>
          .
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {items.map((i) => {
            const inside = (
              <>
                <span aria-hidden="true" className={cn("mt-2 size-2 flex-none rounded-full", i.readAt ? "bg-transparent" : "bg-primary")} />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="font-semibold text-[15px] leading-[1.35]">
                    {i.title}
                    {i.readAt ? null : <span className="sr-only"> (new)</span>}
                  </span>
                  {i.body ? <span className="text-[14px] text-ink-dim leading-[1.5]">{i.body}</span> : null}
                  <span className="text-[12.5px] text-muted-foreground">
                    <span className={cn(i.kind !== "update" && "font-semibold text-honey-ink")}>{KINDS[i.kind]}</span> · {relativeTime(i.createdAt, now, timeZone)}
                  </span>
                </span>
              </>
            );
            const box = "flex gap-3 rounded-[20px] border bg-card px-5 py-4";
            return (
              <li key={i.id}>
                {i.sessionId ? (
                  <Link className={cn(box, "hover:border-primary")} href={`/s/${encodeURIComponent(i.sessionId)}`}>
                    {inside}
                  </Link>
                ) : (
                  <div className={box}>{inside}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
