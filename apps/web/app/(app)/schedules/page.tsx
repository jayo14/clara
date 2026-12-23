import { calendarEvents } from "@shared/connectors/google-calendar";
import { googleAccessToken, googleLink } from "@shared/connectors/google";
import type { HatId } from "@shared/hats";
import { repeatLabel } from "@shared/repeat";
import { findFreeSlot, listItems, nextToSchedule } from "@shared/schedule";
import { atMinutes, addDays, dayKey, daysIn, parseDay, rangeTitle, type ScheduleView, slotPhrase, step } from "@shared/schedule-view";
import { listTasks, type Task } from "@shared/tasks";
import { pageContext } from "@/lib/page";
import { getAuth } from "@/lib/server";
import { Calendar } from "./calendar";
import type { Entry } from "./types";

export const metadata = { title: "Schedules" };

const RUNNING: Record<NonNullable<Task["status"]>, string> = {
  planning: "Running",
  executing: "Running",
  waiting: "Needs your OK",
  completed: "Done",
  failed: "Failed",
  stopped: "Stopped",
};

export default async function SchedulesPage({ searchParams }: { readonly searchParams: Promise<{ readonly view?: string; readonly date?: string }> }) {
  const { user, db, timeZone, now } = await pageContext();
  const params = await searchParams;
  const view: ScheduleView = params.view === "day" || params.view === "month" ? params.view : "week";
  const today = dayKey(now, timeZone);
  const day = parseDay(params.date) ?? today;
  const days = daysIn(view, day);
  const from = atMinutes(days[0]!, 0, timeZone);
  const to = atMinutes(addDays(days.at(-1)!, 1), 0, timeZone);
  // Suggestions look a week ahead, whatever the page shows.
  const ahead = new Date(now.getTime() + 8 * 86_400_000);

  const google = await googleLink(db, user.userId);
  const token = google.connectors.includes("calendar") ? await getAuth().then((auth) => googleAccessToken(auth, db, user.userId)).catch(() => null) : null;
  const events = (a: Date, b: Date) => (token ? calendarEvents(token.token, a, b).catch(() => null) : Promise.resolve([]));
  const [items, soon, tasks, shownEvents, soonEvents] = await Promise.all([
    listItems(db, user.userId, from, to),
    listItems(db, user.userId, now, ahead),
    listTasks(db, user.userId),
    events(from, to),
    events(now, ahead),
  ]);
  const calendarFailed = google.connectors.includes("calendar") && (token === null || shownEvents === null);

  const bySession = new Map(tasks.map((t) => [t.sessionId, t]));
  const entries: Entry[] = items.map((i) => {
    const task = i.sessionId ? bySession.get(i.sessionId) : undefined;
    const hat: HatId = task?.hats[0] ?? "clara";
    return {
      id: i.id,
      kind: i.kind,
      title: i.title,
      note: i.note,
      start: i.startsAt?.toISOString() ?? null,
      minutes: i.durationMinutes,
      allDay: i.allDay,
      day: i.startsAt ? dayKey(i.startsAt, timeZone) : null,
      due: i.dueAt ? dayKey(i.dueAt, timeZone) : null,
      done: i.doneAt !== null,
      ...(i.kind === "clara"
        ? {
            hat,
            state: i.runState === "failed" ? (i.runError ?? "Couldn't start") : task?.status ? RUNNING[task.status] : i.runState === "scheduled" ? "Scheduled" : i.runState === "started" && i.routine ? "Nothing needed you" : "Starting",
            sessionId: i.sessionId,
          }
        : {}),
      movable: i.kind !== "clara" || i.runState === "scheduled",
      prompt: i.prompt,
      ...(i.repeat ? { repeats: repeatLabel(i.repeat) } : {}),
    };
  });
  for (const e of shownEvents ?? []) {
    entries.push({
      id: e.id,
      kind: "event",
      title: e.title,
      note: e.place,
      start: e.start.toISOString(),
      minutes: e.minutes,
      allDay: e.allDay,
      day: e.day ?? dayKey(e.start, timeZone),
      due: null,
      done: false,
      movable: false,
      google: true,
      url: e.url,
      prompt: null,
    });
  }

  const todo = nextToSchedule(soon);
  const busy = [...soon, ...(soonEvents ?? []).map((e) => ({ startsAt: e.start, durationMinutes: e.minutes, allDay: e.allDay }))];
  const slot = todo ? findFreeSlot(busy, todo.durationMinutes, now, timeZone) : null;

  return (
    <Calendar
      calendarFailed={calendarFailed}
      day={day}
      days={days}
      entries={entries}
      next={step(view, day, 1)}
      now={now.toISOString()}
      previous={step(view, day, -1)}
      suggestion={todo && slot ? { id: todo.id, title: todo.title, start: slot.start.toISOString(), phrase: slotPhrase(slot.start, slot.freeMinutes, now, timeZone) } : null}
      timeZone={timeZone}
      title={rangeTitle(view, day)}
      today={today}
      view={view}
    />
  );
}
