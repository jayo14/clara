"use client";

import { type FormEvent, useState, useTransition } from "react";
import type { Repeat } from "@shared/repeat";
import type { RoutineId } from "@shared/routines";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { phoneAction, saveRoutineAction, testPhoneAction } from "./actions";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const pad = (n: number) => String(n).padStart(2, "0");
const card = "flex flex-col gap-4 rounded-[22px] border bg-card p-5";
const field = "flex flex-col gap-1.5 font-semibold text-[13px]";
const control = "h-11 rounded-[14px] border border-input bg-card px-3.5 font-normal text-[14px]";
const hour = (h: number) => `${pad(h % 24)}:00`;

type Notice = { ok: boolean; message: string };

export function RoutineCard({
  id,
  title,
  about,
  next,
  time,
  weekday,
  repeat,
  note,
}: {
  readonly id: RoutineId;
  readonly title: string;
  readonly about: string;
  /** When it runs next. Null while it is off. */
  readonly next: string | null;
  readonly time: { hour: number; minute: number };
  readonly weekday: number;
  readonly repeat: Repeat;
  readonly note: string;
}) {
  const [notice, setNotice] = useState<Notice>();
  const [pending, startTransition] = useTransition();
  const on = next !== null;

  const save = (form: HTMLFormElement, turnOn: boolean) => {
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? "");
    const [h = 8, m = 0] = text("time").split(":").map(Number);
    const every = text("every");
    const chosen =
      repeat.every === "hours"
        ? { every: "hours", hours: Number(text("hours")), from: Number(text("from").slice(0, 2)), until: Number(text("until").slice(0, 2)) || 24 }
        : { every: every || repeat.every };
    startTransition(async () =>
      setNotice(
        await saveRoutineAction({ id, on: turnOn, hour: h, minute: m, repeat: chosen, note: text("note"), ...(repeat.every === "week" ? { weekday: Number(text("weekday")) } : {}) }),
      ),
    );
  };

  return (
    <form
      className={card}
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        save(e.currentTarget, true);
      }}
    >
      <div>
        <h3 className="font-medium">
          {title}
          <span className="ml-2 text-muted-foreground text-xs">{on ? `On · next ${next}` : "Off"}</span>
        </h3>
        <p className="text-muted-foreground text-sm">{about}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {repeat.every === "hours" ? (
          <>
            <label className={field}>
              Every
              <select className={control} defaultValue={repeat.hours} name="hours">
                {[1, 2, 3, 4, 6].map((h) => (
                  <option key={h} value={h}>
                    {h === 1 ? "hour" : `${h} hours`}
                  </option>
                ))}
              </select>
            </label>
            <label className={field}>
              From
              <input className={control} defaultValue={hour(repeat.from)} name="from" required step={3600} type="time" />
            </label>
            <label className={field}>
              Until
              <input className={control} defaultValue={hour(repeat.until)} name="until" required step={3600} type="time" />
            </label>
          </>
        ) : (
          <>
            <label className={field}>
              {repeat.every === "week" ? "Day" : "Days"}
              {repeat.every === "week" ? (
                <select className={control} defaultValue={weekday} name="weekday">
                  {DAYS.map((d, i) => (
                    <option key={d} value={i}>
                      {d}
                    </option>
                  ))}
                </select>
              ) : (
                <select className={control} defaultValue={repeat.every} name="every">
                  <option value="weekday">Weekdays</option>
                  <option value="day">Every day</option>
                </select>
              )}
            </label>
            <label className={field}>
              Time
              <input className={control} defaultValue={`${pad(time.hour)}:${pad(time.minute)}`} name="time" required type="time" />
            </label>
          </>
        )}
      </div>
      <label className={field}>
        Anything to keep in mind?
        <Textarea className="font-normal" defaultValue={note} maxLength={1000} name="note" placeholder="Such as: messages from Ada come first" rows={2} />
      </label>
      <div className="flex items-center gap-2">
        <Button disabled={pending} type="submit">
          {on ? "Save" : "Turn on"}
        </Button>
        {on ? (
          <Button disabled={pending} onClick={(e) => e.currentTarget.form && save(e.currentTarget.form, false)} type="button" variant="ghost">
            Turn off
          </Button>
        ) : null}
        <Said notice={notice} />
      </div>
    </form>
  );
}

export function PhoneCard({ topic }: { readonly topic: string | null }) {
  const [notice, setNotice] = useState<Notice>();
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<Notice>) => startTransition(async () => setNotice(await action()));
  return (
    <section className={card}>
      <div>
        <h3 className="font-medium">
          On your phone
          <span className="ml-2 text-muted-foreground text-xs">{topic ? "On" : "Off"}</span>
        </h3>
        <p className="text-muted-foreground text-sm">
          Free, through the ntfy app for iPhone and Android. Only the headline is sent; you open Clara for the rest.
        </p>
      </div>
      {topic ? (
        <p className="text-sm">
          In the ntfy app, subscribe to this topic. Anyone who knows it can read your headlines, so keep it to yourself.
          <code className="mt-2 block select-all break-all rounded-[14px] bg-panel px-3.5 py-2.5 text-[13px]">{topic}</code>
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        {topic ? (
          <>
            <Button disabled={pending} onClick={() => run(testPhoneAction)} variant="outline">
              Send a test
            </Button>
            <Button disabled={pending} onClick={() => run(() => phoneAction(false))} variant="ghost">
              Turn off
            </Button>
          </>
        ) : (
          <Button disabled={pending} onClick={() => run(() => phoneAction(true))}>
            Turn on
          </Button>
        )}
        <Said notice={notice} />
      </div>
    </section>
  );
}

function Said({ notice }: { readonly notice: Notice | undefined }) {
  return notice ? (
    <p className={notice.ok ? "text-sm" : "text-destructive text-sm"} role="status">
      {notice.message}
    </p>
  ) : null;
}
