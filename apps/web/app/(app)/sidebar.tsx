"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/clara/icons";
import type { SidebarTasks } from "@/lib/sidebar";
import { TASKS_CHANGED } from "@/lib/tasks-changed";
import { cn } from "@/lib/utils";

const NAV: readonly { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/inbox", label: "Inbox", icon: "bell" },
  { href: "/chats", label: "Chats", icon: "chat" },
  { href: "/tasks", label: "Tasks", icon: "task" },
  { href: "/agents", label: "Agents", icon: "person" },
  { href: "/workspace", label: "Workspace", icon: "folder" },
  { href: "/capabilities", label: "Capabilities", icon: "capabilities" },
  { href: "/connections", label: "Connections", icon: "plug" },
  { href: "/schedules", label: "Schedules", icon: "clock" },
];

const item = "flex items-center gap-3 rounded-[12px] px-3 py-2.25 font-medium text-[14px] text-ink-soft hover:bg-accent";

export function Sidebar({
  name,
  initials,
  tasks: initial,
}: {
  readonly name: string;
  readonly initials: string;
  readonly tasks: SidebarTasks;
}) {
  const pathname = usePathname();
  const { open, unread, newest, recents, started } = useTasks(initial, pathname);
  useDesktopNotice(newest);
  const [shown, setShown] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: closes the drawer after moving to another page
  useEffect(() => setShown(false), [pathname]);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-linen px-4 lg:hidden">
        <button aria-expanded={shown} aria-label={shown ? "Close menu" : "Open menu"} className="-ml-1 p-1 text-ink-soft" onClick={() => setShown(!shown)} type="button">
          <Icon name={shown ? "close" : "menu"} size={22} />
        </button>
        <span className="font-medium font-serif text-[24px] text-primary">Clara</span>
      </header>
      {shown ? <button aria-label="Close menu" className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setShown(false)} type="button" /> : null}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-68 flex-none flex-col gap-1 overflow-y-auto border-r bg-linen px-3.5 py-4.5 lg:sticky lg:top-0 lg:z-10 lg:h-dvh",
          !shown && "max-lg:hidden",
        )}
      >
        <div className="flex items-center px-2.5 pt-0.5 pb-3.5">
          <span className="font-medium font-serif text-[28px] text-primary">Clara</span>
        </div>
        {/* A full load on purpose: a new task must start from a clean conversation. */}
        <a className="mb-2.5 flex items-center gap-2.5 rounded-[14px] bg-primary px-3.5 py-2.75 font-semibold text-[14px] text-white hover:bg-primary/90" href="/">
          <Icon name="plus" />
          New task
        </a>
        <nav aria-label="Main" className="flex flex-col gap-1">
          {NAV.map(({ href, label, icon }) => {
            const inTask = started || pathname.startsWith("/s/");
            const active = href === "/" ? pathname === "/" && !inTask : pathname === href || pathname.startsWith(`${href}/`) || (href === "/chats" && inTask);
            const className = cn(item, active && "bg-accent-strong text-foreground hover:bg-accent-strong");
            const inside = (
              <>
                <Icon name={icon} />
                {label}
                {href === "/tasks" && open > 0 ? (
                  <span className="ml-auto rounded-full bg-primary px-2 py-0.5 font-semibold text-[11px] text-white">
                    {open}
                    <span className="sr-only"> in progress</span>
                  </span>
                ) : null}
                {href === "/inbox" && unread > 0 ? (
                  <span className="ml-auto rounded-full bg-honey px-2 py-0.5 font-semibold text-[11px] text-honey-ink">
                    {unread}
                    <span className="sr-only"> new</span>
                  </span>
                ) : null}
              </>
            );
            return href === "/" ? (
              <a aria-current={active ? "page" : undefined} className={className} href={href} key={href}>
                {inside}
              </a>
            ) : (
              <Link aria-current={active ? "page" : undefined} className={className} href={href} key={href}>
                {inside}
              </Link>
            );
          })}
        </nav>
        {recents.length > 0 ? (
          <>
            <span className="px-3 pt-4.5 pb-1.5 font-semibold text-[12px] text-label">Recents</span>
            {recents.map((r) => (
              <Link className="block flex-none truncate rounded-[10px] px-3 py-1.75 font-medium text-[13px] text-ink-dim hover:bg-accent" href={`/s/${encodeURIComponent(r.id)}`} key={r.id}>
                {r.title}
              </Link>
            ))}
          </>
        ) : null}
        <Link className="mt-auto flex items-center gap-2.5 rounded-[16px] p-2.5 text-ink-soft hover:bg-accent" href="/settings">
          <span className="flex size-8.5 flex-none items-center justify-center rounded-full bg-primary font-semibold text-[13px] text-background">{initials}</span>
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-semibold text-[14px]">{name}</span>
            <span className="text-[12px] text-muted-foreground">Personal workspace</span>
          </span>
          <span className="ml-auto text-muted-foreground">
            <Icon name="sliders" />
            <span className="sr-only">Settings</span>
          </span>
        </Link>
      </aside>
    </>
  );
}

/** Shows a new notification on the desktop while Clara is open in a tab the person isn't looking at. */
function useDesktopNotice(newest: SidebarTasks["newest"]) {
  const seen = useRef(newest?.id);
  useEffect(() => {
    if (!newest || newest.id === seen.current) return;
    seen.current = newest.id;
    if (typeof Notification === "undefined" || Notification.permission !== "granted" || document.visibilityState === "visible") return;
    const notice = new Notification("Clara", { body: newest.title, tag: newest.id });
    notice.onclick = () => {
      window.focus();
      window.location.assign(newest.sessionId ? `/s/${encodeURIComponent(newest.sessionId)}` : "/inbox");
    };
  }, [newest]);
}

/** The task list, read again when a task starts, waits or ends. A chat started from Home keeps Home's path. */
function useTasks(initial: SidebarTasks, pathname: string): SidebarTasks & { started: boolean } {
  const [latest, setLatest] = useState<SidebarTasks>();
  const [started, setStarted] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the server's list is fresh again after any navigation
  useEffect(() => {
    setLatest(undefined);
    setStarted(false);
  }, [initial, pathname]);
  useEffect(() => {
    const read = async () => {
      setStarted(window.location.pathname.startsWith("/s/"));
      const res = await fetch("/api/sidebar", { cache: "no-store" }).catch(() => null);
      if (res?.ok) setLatest((await res.json()) as SidebarTasks);
    };
    const onChange = () => void read();
    window.addEventListener(TASKS_CHANGED, onChange);
    // Scheduled work and check-ins start without this page, so look now and then as well.
    const timer = setInterval(onChange, 60_000);
    return () => {
      window.removeEventListener(TASKS_CHANGED, onChange);
      clearInterval(timer);
    };
  }, []);
  return { ...(latest ?? initial), started };
}
