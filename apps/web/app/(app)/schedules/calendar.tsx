"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type DragEvent, useEffect, useLayoutEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { atMinutes, clock, dayKey, dayNumber, duration, lanesFor, minutesInto, type ScheduleView, weekdayShort } from "@shared/schedule-view";
import { HAT_BACKGROUNDS, HatAvatar } from "@/components/clara/hat";
import { Icon } from "@/components/clara/icons";
import { Card, Label, PillButton, pillClass } from "@/components/clara/ui";
import { cn } from "@/lib/utils";
import { moveItemAction, setDoneAction } from "./actions";
import { AddDialog, EntryDialog, type NewEntry } from "./dialogs";
import type { Entry } from "./types";

const HOUR = 48;
const SNAP = 30;
const VIEWS: readonly { id: ScheduleView; label: string }[] = [
  { id: "day", label: "Day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
];
const LINES = "[background-image:repeating-linear-gradient(to_bottom,transparent_0,transparent_47px,#EEE8D8_47px,#EEE8D8_48px)]";

type Move = { id: string; start: string; day: string } | { id: string; done: boolean };

export function Calendar({
  view,
  day,
  days,
  today,
  title,
  previous,
  next,
  entries: saved,
  now,
  timeZone,
  suggestion,
  calendarFailed,
}: {
  readonly view: ScheduleView;
  readonly day: string;
  readonly days: readonly string[];
  readonly today: string;
  readonly title: string;
  readonly previous: string;
  readonly next: string;
  readonly entries: readonly Entry[];
  readonly now: string;
  readonly timeZone: string;
  readonly suggestion: { id: string; title: string; start: string; phrase: string } | null;
  readonly calendarFailed: boolean;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [entries, change] = useOptimistic(saved, (all: readonly Entry[], move: Move) =>
    all.map((e) => (e.id !== move.id ? e : "done" in move ? { ...e, done: move.done } : { ...e, start: move.start, day: move.day, allDay: false })),
  );
  const [error, setError] = useState<string>();
  const [dragging, setDragging] = useState<string>();
  const [adding, setAdding] = useState<NewEntry>();
  const [open, setOpen] = useState<string>();
  const [dismissed, setDismissed] = useState<string>();
  const clockNow = useNow(now);

  const href = (v: ScheduleView, date: string) => `/schedules?view=${v}&date=${date}`;

  function move(id: string, start: Date, minutes?: number) {
    startTransition(async () => {
      change({ id, start: start.toISOString(), day: dayKey(start, timeZone) });
      const result = await moveItemAction(id, start.toISOString(), minutes);
      setError(result.ok ? undefined : result.message);
    });
  }
  function toggle(entry: Entry) {
    startTransition(async () => {
      change({ id: entry.id, done: !entry.done });
      const result = await setDoneAction(entry.id, !entry.done);
      setError(result.ok ? undefined : result.message);
    });
  }

  const opened = entries.find((e) => e.id === open);
  return (
    <div className="flex min-h-dvh flex-col gap-4 px-4 pt-6 pb-5 sm:px-6 lg:h-dvh">
      <div className="flex flex-wrap items-center gap-3.5">
        <div className="flex flex-col">
          <h1 className="font-serif text-[34px] leading-[1.1]">{title}</h1>
          <span className="text-[13px] text-muted-foreground">Events, to dos and Clara's work, in one place</span>
        </div>
        <span className="ml-auto flex flex-wrap items-center gap-2.5">
          <span aria-hidden="true" className="flex items-center gap-3.5 text-[12px] text-ink-dim max-sm:hidden">
            <Key className="border border-line-strong border-l-3 border-l-fainter bg-card">Event</Key>
            <Key className="border-[#8DB097] border-[1.5px] border-dashed bg-[#F1F6EC]">To do</Key>
            <Key className="border border-[#CFE0D2] bg-hat-researcher">Clara working</Key>
          </span>
          <nav aria-label="View" className="flex rounded-full bg-linen p-0.75">
            {VIEWS.map((v) => (
              <Link
                aria-current={v.id === view ? "true" : undefined}
                className={cn("rounded-full px-3.5 py-1.5 font-medium text-[13px]", v.id === view ? "bg-white shadow-[0_1px_3px_rgba(0,0,0,.1)]" : "text-ink-dim hover:text-foreground")}
                href={href(v.id, day)}
                key={v.id}
              >
                {v.label}
              </Link>
            ))}
          </nav>
          <Link className={cn(pillClass, "hover:border-primary")} href={href(view, today)}>
            Today
          </Link>
          <span className="flex gap-1.5">
            <Link aria-label={`Previous ${view}`} className={cn(pillClass, "px-2.5 py-1.75 hover:border-primary")} href={href(view, previous)}>
              ‹
            </Link>
            <Link aria-label={`Next ${view}`} className={cn(pillClass, "px-2.5 py-1.75 hover:border-primary")} href={href(view, next)}>
              ›
            </Link>
          </span>
          <button className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4.5 py-2.25 font-semibold text-[13.5px] text-white hover:bg-primary/90" onClick={() => setAdding({ kind: "event", day })} type="button">
            <Icon name="plus" size={15} weight={2.2} />
            Add
          </button>
        </span>
      </div>
      {error || calendarFailed ? (
        <p className="rounded-[16px] border border-honey-line bg-honey px-4 py-2.5 text-[13px] text-honey-ink" role="status">
          {error ?? "Google Calendar didn't answer, so its events aren't shown. Try again soon, or reconnect it in Connections."}
        </p>
      ) : null}
      <div className="flex min-h-0 flex-1 gap-4 max-lg:flex-col">
        {view === "month" ? (
          <Month day={day} days={days} entries={entries} onDrop={move} onOpen={setOpen} timeZone={timeZone} today={today} />
        ) : (
          <Hours
            clockNow={clockNow}
            days={days}
            dragging={dragging ? entries.find((e) => e.id === dragging) : undefined}
            entries={entries}
            onAdd={(d, minutes) => setAdding({ kind: "event", day: d, minutes })}
            onDrag={setDragging}
            onDrop={move}
            onOpen={setOpen}
            onToggle={toggle}
            timeZone={timeZone}
            today={today}
          />
        )}
        <aside className="flex min-w-0 flex-[0_0_300px] flex-col gap-3">
          <Todos dragging={dragging} entries={entries} onAdd={() => setAdding({ kind: "todo", day })} onDrag={setDragging} onOpen={setOpen} onToggle={toggle} timeZone={timeZone} today={today} />
          {suggestion && suggestion.id !== dismissed ? (
            <div className="flex items-start gap-3 rounded-[24px] bg-sage px-4 py-3.5">
              <HatAvatar hat="clara" size={30} />
              <span className="flex min-w-0 flex-col gap-2 text-[13px] leading-[1.4]">
                <span>
                  <b className="font-bold">Clara</b> found {suggestion.phrase} for "{suggestion.title}".
                </span>
                <span className="flex gap-2">
                  <button
                    className="rounded-full bg-primary px-3.5 py-1.5 font-semibold text-white hover:bg-primary/90"
                    onClick={() => {
                      const start = new Date(suggestion.start);
                      move(suggestion.id, start);
                      const key = dayKey(start, timeZone);
                      if (!days.includes(key)) router.push(href(view, key));
                    }}
                    type="button"
                  >
                    Schedule it
                  </button>
                  <button className="px-2 py-1.5 text-ink-mid hover:text-foreground" onClick={() => setDismissed(suggestion.id)} type="button">
                    Not now
                  </button>
                </span>
              </span>
            </div>
          ) : null}
        </aside>
      </div>
      {adding ? <AddDialog initial={adding} onClose={() => setAdding(undefined)} timeZone={timeZone} /> : null}
      {opened ? <EntryDialog entry={opened} key={opened.id} onClose={() => setOpen(undefined)} onToggle={() => toggle(opened)} timeZone={timeZone} /> : null}
    </div>
  );
}

function useNow(initial: string): Date {
  const [at, setAt] = useState(() => new Date(initial));
  useEffect(() => {
    const timer = setInterval(() => setAt(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return at;
}

const Key = ({ className, children }: { readonly className: string; readonly children: string }) => (
  <span className="flex items-center gap-1.5">
    <span className={cn("box-content size-3 rounded-[4px]", className)} />
    {children}
  </span>
);

const dragProps = (entry: Entry, onDrag: (id?: string) => void) =>
  entry.movable
    ? {
        draggable: true,
        onDragStart: (e: DragEvent) => {
          e.dataTransfer.setData("text/plain", entry.id);
          e.dataTransfer.effectAllowed = "move";
          onDrag(entry.id);
        },
        onDragEnd: () => onDrag(undefined),
      }
    : {};

function Hours({
  days,
  entries,
  today,
  timeZone,
  clockNow,
  dragging,
  onDrag,
  onDrop,
  onOpen,
  onToggle,
  onAdd,
}: {
  readonly days: readonly string[];
  readonly entries: readonly Entry[];
  readonly today: string;
  readonly timeZone: string;
  readonly clockNow: Date;
  readonly dragging?: Entry;
  readonly onDrag: (id?: string) => void;
  readonly onDrop: (id: string, start: Date) => void;
  readonly onOpen: (id: string) => void;
  readonly onToggle: (entry: Entry) => void;
  readonly onAdd: (day: string, minutes: number) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState<{ day: string; minutes: number }>();
  const ghost = Math.max(20, ((dragging?.minutes ?? 0) / 60) * HOUR - 3);
  const columns = { gridTemplateColumns: `48px repeat(${days.length}, minmax(0, 1fr))` };
  const wide = days.length > 1 && "min-w-170";

  // Opens on the working day; the rest of the clock is a scroll away.
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 8 * HOUR;
  }, []);

  const at = (e: DragEvent<HTMLElement>) => {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    return Math.min(24 * 60 - SNAP, Math.max(0, Math.floor(((y / HOUR) * 60) / SNAP) * SNAP));
  };

  return (
    <Card className="flex min-w-0 flex-[1_1_0] flex-col overflow-x-auto overflow-y-hidden rounded-[28px] max-lg:h-[75vh] max-lg:flex-none">
      <div className={cn("grid border-line-soft border-b", wide)} style={columns}>
        <span />
        {days.map((d) => (
          <div className="flex flex-col items-center gap-0.5 border-line-soft border-l px-1.5 py-2" key={d}>
            <span className="font-semibold text-[11px] text-label uppercase">{weekdayShort(d)}</span>
            <span className={cn("inline-flex size-7.5 items-center justify-center rounded-full font-semibold text-[15px]", d === today && "bg-primary text-white")}>{dayNumber(d)}</span>
          </div>
        ))}
      </div>
      <div className={cn("grid border-b", wide)} style={columns}>
        <span className="pt-2 pr-1.5 text-right text-[10px] text-faint">all day</span>
        {days.map((d) => (
          <div className="flex min-h-7.5 min-w-0 flex-col gap-0.5 border-line-soft border-l p-1" key={d}>
            {entries
              .filter((e) => e.allDay && e.day === d)
              .map((e) => (
                <button className="block truncate rounded-[8px] bg-sage px-1.75 py-0.75 text-left font-semibold text-[11px] text-primary" key={e.id} onClick={() => onOpen(e.id)} type="button">
                  {e.title}
                </button>
              ))}
            {entries
              .filter((e) => e.kind === "todo" && !e.done && e.due === d)
              .map((e) => (
                <button className="block truncate rounded-[8px] bg-honey px-1.75 py-0.75 text-left font-semibold text-[11px] text-honey-ink" key={`due-${e.id}`} onClick={() => onOpen(e.id)} type="button">
                  Due: {e.title}
                </button>
              ))}
          </div>
        ))}
      </div>
      <div className={cn("min-h-0 flex-1 overflow-y-auto overflow-x-hidden", wide)} ref={scroller}>
        <div className="grid" style={columns}>
          <div className="pt-1.75">
            {Array.from({ length: 24 }, (_, h) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the hours of a day
              <div className="-translate-y-1.75 h-12 pr-2 text-right text-[11px] text-faint" key={h}>
                {clock(h * 60)}
              </div>
            ))}
          </div>
          {days.map((d) => {
            const weekday = weekdayShort(d);
            const blocks = entries
              .filter((e) => e.start && !e.allDay && e.day === d)
              .map((e) => {
                const from = minutesInto(new Date(e.start!), timeZone);
                return { entry: e, id: e.id, from, to: Math.min(24 * 60, from + e.minutes) };
              });
            const lanes = lanesFor(blocks);
            return (
              // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: Add and each item's dialog do the same from the keyboard
              <div
                className={cn("relative border-line-soft border-l", LINES, d === today ? "bg-[#F7F9F1]" : weekday === "Sat" || weekday === "Sun" ? "bg-panel-faint" : "")}
                key={d}
                onDoubleClick={(e) => {
                  if (e.target !== e.currentTarget) return;
                  onAdd(d, Math.floor((e.nativeEvent.offsetY / HOUR) * 2) * 30);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(undefined);
                }}
                onDragOver={(e) => {
                  if (!dragging) return;
                  e.preventDefault();
                  const minutes = at(e);
                  if (over?.day !== d || over.minutes !== minutes) setOver({ day: d, minutes });
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(undefined);
                  const id = e.dataTransfer.getData("text/plain");
                  if (dragging?.id === id) onDrop(id, atMinutes(d, at(e), timeZone));
                }}
                style={{ height: 24 * HOUR }}
              >
                {blocks.map((b) => {
                  const { lane, lanes: of } = lanes.get(b.id) ?? { lane: 0, lanes: 1 };
                  return (
                    <Block
                      entry={b.entry}
                      key={b.id}
                      onDrag={onDrag}
                      onOpen={onOpen}
                      onToggle={onToggle}
                      style={{
                        top: (b.from / 60) * HOUR,
                        height: Math.max(20, ((b.to - b.from) / 60) * HOUR - 3),
                        left: `calc(${(lane / of) * 100}% + 3px)`,
                        width: `calc(${100 / of}% - 6px)`,
                      }}
                    />
                  );
                })}
                {over?.day === d && dragging ? (
                  <div
                    className="pointer-events-none absolute inset-x-0.75 flex gap-1.5 overflow-hidden rounded-[12px] border-2 border-primary border-dashed bg-[rgba(220,230,216,.6)] px-2 py-1.5"
                    style={{ top: (over.minutes / 60) * HOUR, height: ghost }}
                  >
                    <BlockText height={ghost} note={`Drop here · ${clock(over.minutes)}`} title={dragging.title} />
                  </div>
                ) : null}
                {d === today && dayKey(clockNow, timeZone) === d ? (
                  <div className="pointer-events-none absolute inset-x-0 h-0.5 bg-clay" style={{ top: (minutesInto(clockNow, timeZone) / 60) * HOUR }}>
                    <span className="-left-1 -top-0.75 absolute size-2 rounded-full bg-clay" />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}

/** `height` is the block's own: an hour has room for one line of title, half an hour for nothing else. */
const BlockText = ({ title, note, height, done }: { readonly title: string; readonly note: string; readonly height: number; readonly done?: boolean }) => (
  <span className="flex min-w-0 flex-col gap-0.25 text-left">
    <span className={cn("font-semibold text-[12px] leading-[1.25]", height < ROOMY ? "truncate" : "line-clamp-2", done && "text-muted-foreground line-through")}>{title}</span>
    {height < TIGHT ? null : <span className="truncate text-[11px] text-muted-foreground leading-[1.3]">{note}</span>}
  </span>
);

const TIGHT = 40;
const ROOMY = 58;

/** A to do this long reads as deep work. */
const DEEP = 120;

function look(e: Entry): string {
  if (e.kind === "event") return "border border-l-4 border-l-fainter bg-card";
  if (e.kind === "clara") return cn(HAT_BACKGROUNDS[e.hat ?? "clara"], "border border-[#CFE0D2]");
  if (e.minutes >= DEEP) return "border border-[#DDD2B0] bg-hat-document";
  return "border-[#8DB097] border-[1.5px] border-dashed bg-[#F1F6EC]";
}

function Block({
  entry,
  style,
  onDrag,
  onOpen,
  onToggle,
}: {
  readonly entry: Entry;
  readonly style: { top: number; height: number; left: string; width: string };
  readonly onDrag: (id?: string) => void;
  readonly onOpen: (id: string) => void;
  readonly onToggle: (entry: Entry) => void;
}) {
  const note = entry.kind === "clara" ? (entry.state ?? "") : entry.done ? "Done" : entry.note || duration(entry.minutes);
  return (
    <div className={cn("absolute flex gap-1.5 overflow-hidden rounded-[12px] px-2", style.height < TIGHT ? "py-0.5" : "py-1.5", look(entry), entry.movable && "cursor-grab")} style={style} {...dragProps(entry, onDrag)}>
      {entry.kind === "todo" ? <Tick entry={entry} onToggle={onToggle} small /> : entry.kind === "clara" ? <HatAvatar hat={entry.hat ?? "clara"} size={22} /> : null}
      <button className="flex min-w-0 flex-1 cursor-pointer before:absolute before:inset-0" onClick={() => onOpen(entry.id)} type="button">
        <BlockText done={entry.done} height={style.height} note={note} title={entry.title} />
      </button>
    </div>
  );
}

function Tick({ entry, onToggle, small }: { readonly entry: Entry; readonly onToggle: (entry: Entry) => void; readonly small?: boolean }) {
  return (
    <button
      aria-checked={entry.done}
      aria-label={`${entry.title}: done`}
      className={cn(
        "relative z-[1] inline-flex flex-none items-center justify-center",
        small ? "mt-0.25 size-3.5 rounded-[5px]" : "size-5 rounded-[7px]",
        entry.done ? "bg-primary text-white" : small ? "border-[#6F9A7C] border-[1.6px]" : "border-[#A9A38D] border-[1.8px]",
      )}
      onClick={() => onToggle(entry)}
      role="checkbox"
      type="button"
    >
      {entry.done ? <Icon name="check" size={small ? 10 : 12} weight={small ? 3.2 : 2.8} /> : null}
    </button>
  );
}

function Month({
  day,
  days,
  entries,
  today,
  timeZone,
  onOpen,
  onDrop,
}: {
  readonly day: string;
  readonly days: readonly string[];
  readonly entries: readonly Entry[];
  readonly today: string;
  readonly timeZone: string;
  readonly onOpen: (id: string) => void;
  readonly onDrop: (id: string, start: Date) => void;
}) {
  return (
    <Card className="flex min-w-0 flex-[1_1_0] flex-col overflow-auto rounded-[28px]">
      <div className="grid min-w-170 grid-cols-7 border-line-soft border-b">
        {days.slice(0, 7).map((d) => (
          <span className="border-line-soft border-l py-2 text-center font-semibold text-[11px] text-label uppercase first:border-l-0" key={d}>
            {weekdayShort(d)}
          </span>
        ))}
      </div>
      <div className="grid min-w-170 flex-1 auto-rows-fr grid-cols-7">
        {days.map((d) => {
          const here = entries.filter((e) => e.day === d).sort((a, b) => Number(b.allDay) - Number(a.allDay) || (a.start ?? "").localeCompare(b.start ?? ""));
          return (
            // biome-ignore lint/a11y/noStaticElementInteractions: a drop target; each item's dialog moves it from the keyboard
            <div
              className={cn("flex min-h-24 min-w-0 flex-col gap-1 border-line-soft border-b border-l p-1.5 [&:nth-child(7n+1)]:border-l-0", d === today ? "bg-[#F7F9F1]" : d.slice(0, 7) !== day.slice(0, 7) && "bg-panel-faint")}
              key={d}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const entry = entries.find((x) => x.id === e.dataTransfer.getData("text/plain"));
                if (entry?.movable) onDrop(entry.id, atMinutes(d, entry.start ? minutesInto(new Date(entry.start), timeZone) : 9 * 60, timeZone));
              }}
            >
              <Link
                className={cn("inline-flex size-6 items-center justify-center rounded-full font-semibold text-[12px]", d === today ? "bg-primary text-white" : d.slice(0, 7) === day.slice(0, 7) ? "hover:bg-linen" : "text-faint")}
                href={`/schedules?view=day&date=${d}`}
              >
                {dayNumber(d)}
              </Link>
              {here.slice(0, 3).map((e) => (
                <button className={cn("truncate rounded-[8px] px-1.75 py-0.5 text-left font-semibold text-[11px]", look(e), e.done && "text-muted-foreground line-through")} key={e.id} onClick={() => onOpen(e.id)} type="button" {...dragProps(e, () => {})}>
                  {e.title}
                </button>
              ))}
              {here.length > 3 ? (
                <Link className="px-1.75 text-[11px] text-muted-foreground hover:underline" href={`/schedules?view=day&date=${d}`}>
                  {here.length - 3} more
                </Link>
              ) : null}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function Todos({
  entries,
  today,
  timeZone,
  dragging,
  onDrag,
  onToggle,
  onOpen,
  onAdd,
}: {
  readonly entries: readonly Entry[];
  readonly today: string;
  readonly timeZone: string;
  readonly dragging?: string;
  readonly onDrag: (id?: string) => void;
  readonly onToggle: (entry: Entry) => void;
  readonly onOpen: (id: string) => void;
  readonly onAdd: () => void;
}) {
  const [show, setShow] = useState<"all" | "mine" | "clara">("all");
  const all = useMemo(() => entries.filter((e) => e.kind !== "event"), [entries]);
  const shown = all.filter((e) => show === "all" || (show === "clara") === (e.kind === "clara"));
  const timed = shown.filter((e) => e.day !== null);
  const isToday = timed.some((e) => e.day === today);
  const loose = shown.filter((e) => e.day === null);
  const done = all.filter((e) => e.done).length;

  const row = (e: Entry) => {
    const start = e.start ? minutesInto(new Date(e.start), timeZone) : null;
    const when = e.day && start !== null ? `${e.day === today ? "Today" : weekdayShort(e.day)} · ${clock(start)}` : "";
    const detail = e.done ? "Done" : when ? (e.kind === "clara" && e.state !== "Scheduled" ? `${when} · ${e.state}` : when) : `${duration(e.minutes)}${dragging === e.id ? " · dragging" : e.due ? ` · due ${weekdayShort(e.due)}` : ""}`;
    return (
      <div className={cn("relative flex items-center gap-2.5 border-line-soft border-t px-1 py-2.5", e.movable && "cursor-grab")} key={e.id} {...dragProps(e, onDrag)}>
        {e.kind === "todo" ? <Tick entry={e} onToggle={onToggle} /> : <span aria-hidden="true" className="size-5 flex-none rounded-[7px] border-[#A9A38D] border-[1.8px]" />}
        <button className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.25 text-left before:absolute before:inset-0" onClick={() => onOpen(e.id)} type="button">
          <span className={cn("font-medium text-[13.5px]", e.done && "text-muted-foreground line-through")}>{e.title}</span>
          <span className="text-[12px] text-muted-foreground">{detail}</span>
        </button>
        {e.kind === "clara" ? <HatAvatar hat={e.hat ?? "clara"} size={22} /> : null}
        {e.day && !e.done && start !== null ? (
          <span className="whitespace-nowrap rounded-full bg-sage px-2 py-0.75 font-semibold text-[11px] text-primary">{e.day === today ? clock(start) : weekdayShort(e.day)}</span>
        ) : null}
      </div>
    );
  };

  return (
    <Card className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[28px] px-4.5 pt-4.5 pb-2">
      <div className="flex items-center justify-between">
        <h2 className="font-serif text-[24px]">To do</h2>
        <span className="text-[12px] text-muted-foreground">
          {all.length - done} open · {done} done
        </span>
      </div>
      <div className="mt-2.5 mb-1.5 flex gap-1.5">
        {(["all", "mine", "clara"] as const).map((s) => (
          <PillButton aria-pressed={show === s} className={cn("px-3 py-1.25", show === s && "border-primary bg-primary text-white")} key={s} onClick={() => setShow(s)}>
            {s === "all" ? "All" : s === "mine" ? "Mine" : "Clara's"}
          </PillButton>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {timed.length > 0 ? <Label className="block pt-2">{isToday ? "Today" : "On the calendar"}</Label> : null}
        {timed.map(row)}
        {loose.length > 0 ? <Label className={cn("block", timed.length > 0 ? "pt-3.5" : "pt-2")}>Not scheduled · drag onto the calendar</Label> : null}
        {loose.map(row)}
        {shown.length === 0 ? <p className="py-3 text-[13px] text-muted-foreground">Nothing to do here.</p> : null}
      </div>
      <button className="mt-auto mb-2.5 flex items-center gap-2 rounded-[16px] border border-line-strong border-dashed px-3 py-2.5 text-[13px] text-muted-foreground hover:border-primary" onClick={onAdd} type="button">
        <Icon name="plus" size={16} />
        Add a to do
      </button>
    </Card>
  );
}
