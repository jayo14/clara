import { z } from "zod";

/** The person's own Google Calendar events, read for the Schedules page. Nothing is stored. */

export interface CalendarEvent {
  id: string;
  title: string;
  place: string;
  start: Date;
  minutes: number;
  allDay: boolean;
  /** For an all-day event, its first day as YYYY-MM-DD. It has no timezone. */
  day: string | null;
  url: string | null;
}

const When = z.object({ date: z.string().optional(), dateTime: z.string().optional() });
const Events = z.object({
  items: z
    .array(
      z.object({
        id: z.string(),
        summary: z.string().optional(),
        location: z.string().optional(),
        hangoutLink: z.string().optional(),
        htmlLink: z.string().optional(),
        status: z.string().optional(),
        start: When.optional(),
        end: When.optional(),
      }),
    )
    .default([]),
});

export async function calendarEvents(token: string, from: Date, to: Date, fetchImpl: typeof fetch = fetch): Promise<CalendarEvent[]> {
  const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
  url.search = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "250" }).toString();
  const response = await fetchImpl(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000), cache: "no-store" });
  if (!response.ok) throw new Error(`Google Calendar answered ${response.status}.`);
  return Events.parse(await response.json()).items.flatMap((e) => {
    const start = e.start?.dateTime ?? e.start?.date;
    const end = e.end?.dateTime ?? e.end?.date;
    if (e.status === "cancelled" || !start || !end) return [];
    return [
      {
        id: `google:${e.id}`,
        title: e.summary ?? "Busy",
        place: e.location ?? (e.hangoutLink ? "Google Meet" : ""),
        start: new Date(start),
        minutes: Math.max(15, Math.round((Date.parse(end) - Date.parse(start)) / 60_000)),
        allDay: !e.start?.dateTime,
        day: e.start?.date ?? null,
        url: e.htmlLink?.startsWith("https://") ? e.htmlLink : null,
      },
    ];
  });
}
