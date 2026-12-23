import type { HatId } from "@shared/hats";

/** One thing on the Schedules page, ready for the browser. */
export interface Entry {
  readonly id: string;
  readonly kind: "event" | "todo" | "clara";
  readonly title: string;
  readonly note: string;
  readonly start: string | null;
  readonly minutes: number;
  readonly allDay: boolean;
  /** The day it sits on, in the person's timezone. */
  readonly day: string | null;
  readonly due: string | null;
  readonly done: boolean;
  readonly movable: boolean;
  readonly prompt: string | null;
  /** "Every weekday", for work that repeats. */
  readonly repeats?: string;
  /** Clara's work: which hat, how it stands, and its chat once it started. */
  readonly hat?: HatId;
  readonly state?: string;
  readonly sessionId?: string | null;
  /** From Google Calendar: shown here, changed there. */
  readonly google?: boolean;
  readonly url?: string | null;
}
