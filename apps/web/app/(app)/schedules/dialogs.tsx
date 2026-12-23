"use client";

import Link from "next/link";
import { type FormEvent, type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import { atMinutes, clock, duration, minutesInto, weekdayShort } from "@shared/schedule-view";
import { type Repeat, repeatLabel } from "@shared/repeat";
import { outlineClass, primaryClass } from "@/components/clara/ui";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { addItemAction, moveItemAction, removeItemAction } from "./actions";
import type { Entry } from "./types";

export interface NewEntry {
  readonly kind: Entry["kind"];
  readonly day: string;
  readonly minutes?: number;
}

const REPEATS: Record<string, Repeat> = {
  day: { every: "day" },
  weekday: { every: "weekday" },
  week: { every: "week" },
  month: { every: "month" },
};
const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 210, 240, 360, 480];
const field = "flex flex-col gap-1.5 font-semibold text-[13px]";
const control = "h-11 rounded-[14px] border border-input bg-card px-3.5 font-normal text-[14px]";
const pad = (n: number) => String(n).padStart(2, "0");
const toTime = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
const fromTime = (value: string) => {
  const [h = 0, m = 0] = value.split(":").map(Number);
  return h * 60 + m;
};

function Shell({ title, onClose, children }: { readonly title: string; readonly onClose: () => void; readonly children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog
      aria-label={title}
      className="m-auto w-120 max-w-[92%] rounded-[32px] bg-card p-7 text-foreground shadow-[0_30px_80px_rgba(20,41,31,.35)] backdrop:bg-[rgba(27,31,26,.45)]"
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
      onClose={onClose}
      ref={dialog}
    >
      {children}
    </dialog>
  );
}

function DurationSelect({ value }: { readonly value: number }) {
  const options = DURATIONS.includes(value) ? DURATIONS : [...DURATIONS, value].sort((a, b) => a - b);
  return (
    <select className={control} defaultValue={value} name="duration">
      {options.map((d) => (
        <option key={d} value={d}>
          {duration(d)}
        </option>
      ))}
    </select>
  );
}

export function AddDialog({ initial, timeZone, onClose }: { readonly initial: NewEntry; readonly timeZone: string; readonly onClose: () => void }) {
  const [kind, setKind] = useState(initial.kind);
  const [allDay, setAllDay] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const day = text("day");
    const time = text("time");
    const due = text("due");
    if (kind === "event" && !day) return setError("Pick a day.");
    startTransition(async () => {
      const result = await addItemAction({
        kind,
        title: text("title"),
        note: text("note"),
        startsAt: day && (time || allDay) ? atMinutes(day, allDay ? 0 : fromTime(time), timeZone).toISOString() : null,
        durationMinutes: Number(form.get("duration") ?? 60),
        allDay: kind === "event" && allDay,
        dueAt: kind === "todo" && due ? atMinutes(due, 23 * 60 + 59, timeZone).toISOString() : null,
        prompt: kind === "clara" ? text("prompt") : null,
        repeat: kind === "clara" ? (REPEATS[text("repeat")] ?? null) : null,
      });
      if (result.ok) onClose();
      else setError(result.message);
    });
  }

  return (
    <Shell onClose={onClose} title="Add to your schedule">
      <form className="flex flex-col gap-4" onSubmit={onSubmit}>
        <h2 className="font-serif text-[28px]">Add to your schedule</h2>
        <div aria-label="Kind" className="flex self-start rounded-full bg-linen p-0.75" role="radiogroup">
          {(["event", "todo", "clara"] as const).map((k) => (
            <label className={cn("cursor-pointer rounded-full px-3.5 py-1.5 font-medium text-[13px] has-focus-visible:ring-4 has-focus-visible:ring-ring/12", kind === k ? "bg-white shadow-[0_1px_3px_rgba(0,0,0,.1)]" : "text-ink-dim")} key={k}>
              <input checked={kind === k} className="sr-only" name="kind" onChange={() => setKind(k)} type="radio" value={k} />
              {k === "event" ? "Event" : k === "todo" ? "To do" : "Clara's work"}
            </label>
          ))}
        </div>
        <label className={field}>
          Title
          <Input autoFocus className="font-normal" maxLength={160} name="title" required />
        </label>
        {kind === "clara" ? (
          <label className={field}>
            What should Clara do?
            <Textarea className="font-normal" maxLength={4000} name="prompt" placeholder="She starts on it at this time and asks before anything external." required />
          </label>
        ) : (
          <label className={field}>
            {kind === "event" ? "Place or note" : "Note"}
            <Input className="font-normal" maxLength={400} name="note" />
          </label>
        )}
        <div className="grid grid-cols-3 gap-3">
          <label className={field}>
            Day
            <input className={control} defaultValue={kind === "todo" ? "" : initial.day} key={kind} name="day" required={kind !== "todo"} type="date" />
          </label>
          <label className={field}>
            Time
            <input className={control} defaultValue={kind === "todo" ? "" : toTime(initial.minutes ?? 9 * 60)} disabled={allDay && kind === "event"} key={kind} name="time" required={kind !== "todo"} type="time" />
          </label>
          <label className={field}>
            Length
            <DurationSelect value={60} />
          </label>
        </div>
        {kind === "event" ? (
          <label className="flex items-center gap-2 text-[14px]">
            <input checked={allDay} className="size-4 accent-primary" onChange={(e) => setAllDay(e.target.checked)} type="checkbox" />
            All day
          </label>
        ) : null}
        {kind === "clara" ? (
          <label className={field}>
            Repeat
            <select className={control} defaultValue="" name="repeat">
              <option value="">Just once</option>
              {Object.entries(REPEATS).map(([id, r]) => (
                <option key={id} value={id}>
                  {repeatLabel(r)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {kind === "todo" ? (
          <label className={field}>
            Due
            <input className={control} name="due" type="date" />
          </label>
        ) : null}
        {error ? (
          <p className="text-[13px] text-rose-ink" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex justify-between gap-2.5">
          <button className={cn(outlineClass, "px-4.5 py-2.25 text-[13.5px]")} onClick={onClose} type="button">
            Cancel
          </button>
          <button className={cn(primaryClass, "px-4.5 py-2.25 text-[13.5px]")} disabled={pending} type="submit">
            Add
          </button>
        </div>
      </form>
    </Shell>
  );
}

export function EntryDialog({ entry, timeZone, onClose, onToggle }: { readonly entry: Entry; readonly timeZone: string; readonly onClose: () => void; readonly onToggle: () => void }) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const minutes = entry.start ? minutesInto(new Date(entry.start), timeZone) : null;
  const run = (action: () => Promise<{ ok: true } | { ok: false; message: string }>) =>
    startTransition(async () => {
      const result = await action();
      if (result.ok) onClose();
      else setError(result.message);
    });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const day = String(form.get("day") ?? "");
    const start = day ? atMinutes(day, fromTime(String(form.get("time") || "09:00")), timeZone).toISOString() : null;
    run(() => moveItemAction(entry.id, start, Number(form.get("duration"))));
  }

  return (
    <Shell onClose={onClose} title={entry.title}>
      <form className="flex flex-col gap-4" onSubmit={onSubmit}>
        <div className="flex flex-col gap-1.5">
          <h2 className="font-serif text-[28px] leading-[1.15]">{entry.title}</h2>
          <span className="text-[14px] text-muted-foreground">
            {entry.allDay && entry.day ? `${weekdayShort(entry.day)} · all day` : minutes === null || !entry.day ? `Not scheduled · ${duration(entry.minutes)}` : `${weekdayShort(entry.day)} · ${clock(minutes)} · ${duration(entry.minutes)}`}
            {entry.state ? ` · ${entry.state}` : ""}
            {entry.repeats ? ` · ${entry.repeats}` : ""}
          </span>
          {entry.note ? <p className="text-[14px] leading-[1.5]">{entry.note}</p> : null}
          {entry.prompt ? <p className="max-h-40 overflow-y-auto rounded-[16px] bg-panel px-4 py-3 text-[13.5px] leading-[1.5]">{entry.prompt}</p> : null}
        </div>
        {entry.movable && !entry.allDay ? (
          <div className="grid grid-cols-3 gap-3">
            <label className={field}>
              Day
              <input className={control} defaultValue={entry.day ?? ""} name="day" required={entry.kind !== "todo"} type="date" />
            </label>
            <label className={field}>
              Time
              <input className={control} defaultValue={minutes === null ? "09:00" : toTime(minutes)} name="time" type="time" />
            </label>
            <label className={field}>
              Length
              <DurationSelect value={entry.minutes} />
            </label>
          </div>
        ) : null}
        {error ? (
          <p className="text-[13px] text-rose-ink" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2.5">
          {entry.google ? null : (
            <button className={cn(outlineClass, "px-4.5 py-2.25 text-[13.5px]")} disabled={pending} onClick={() => run(() => removeItemAction(entry.id))} type="button">
              {entry.repeats && entry.movable ? "Delete and stop repeating" : "Delete"}
            </button>
          )}
          {entry.kind === "todo" ? (
            <button
              className={cn(outlineClass, "px-4.5 py-2.25 text-[13.5px]")}
              onClick={() => {
                onToggle();
                onClose();
              }}
              type="button"
            >
              {entry.done ? "Mark as open" : "Mark as done"}
            </button>
          ) : null}
          {entry.sessionId ? (
            <Link className={cn(outlineClass, "px-4.5 py-2.25 text-[13.5px]")} href={`/s/${encodeURIComponent(entry.sessionId)}`}>
              Open the task
            </Link>
          ) : null}
          {entry.url ? (
            <a className={cn(outlineClass, "px-4.5 py-2.25 text-[13.5px]")} href={entry.url} rel="noreferrer" target="_blank">
              Open in Google Calendar
            </a>
          ) : null}
          {entry.movable && !entry.allDay ? (
            <button className={cn(primaryClass, "ml-auto px-4.5 py-2.25 text-[13.5px]")} disabled={pending} type="submit">
              Save
            </button>
          ) : (
            <button className={cn(primaryClass, "ml-auto px-4.5 py-2.25 text-[13.5px]")} onClick={onClose} type="button">
              Done
            </button>
          )}
        </div>
      </form>
    </Shell>
  );
}
