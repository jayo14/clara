import { defineTool } from "eve/tools";
import { z } from "zod";
import { repeatLabel } from "../../shared/repeat";
import { webUserId } from "../lib/principal";

const When = z.iso.datetime({ offset: true }).describe("ISO 8601 with an offset, such as 2027-01-14T15:00:00+01:00.");

export default defineTool({
  description: [
    "Read and change the user's Clara schedule (the Schedules page): events, to dos, and work you do later at a set time.",
    "list shows the coming days and every open to do, and returns the user's timezone: call it before adding anything at a time.",
    "remove takes an item off; for repeating work that ends the whole series.",
    "add with kind 'clara' makes you start `prompt` at that time in a new chat, with the same approvals as now; only do that when the user asked for it.",
    "This is not Google Calendar: use the calendar connection for that.",
  ].join(" "),
  // One flat object: some providers refuse a tool whose input is a choice between several shapes.
  inputSchema: z.object({
    action: z.enum(["list", "add", "move", "complete", "remove"]),
    id: z.string().optional().describe("For move, complete and remove: the item's id from list."),
    days: z.number().int().min(1).max(31).default(7).describe("For list: how many days ahead."),
    kind: z.enum(["event", "todo", "clara"]).optional().describe("For add."),
    title: z.string().min(1).max(160).optional().describe("For add."),
    note: z.string().max(400).optional(),
    startsAt: When.optional().describe("For add and move. ISO 8601 with an offset, such as 2027-01-14T15:00:00+01:00."),
    durationMinutes: z.number().int().min(15).max(1440).optional(),
    dueAt: When.optional(),
    prompt: z.string().max(4000).optional().describe("For add with kind 'clara': the full request, as you'd want to receive it."),
    repeat: z
      .object({
        every: z.enum(["day", "weekday", "week", "month", "hours"]),
        hours: z.number().int().min(1).max(12).optional().describe("For 'hours': how many hours apart."),
        from: z.number().int().min(0).max(23).optional().describe("For 'hours': first hour of the day, 0 to 23."),
        until: z.number().int().min(1).max(24).optional().describe("For 'hours': last hour of the day, 1 to 24."),
      })
      .optional()
      .describe("For add with kind 'clara': repeat from startsAt on, in the user's timezone."),
  }),
  async execute(input, ctx) {
    const ownerId = webUserId(ctx.session.auth.current);
    if (!ownerId || !process.env.DATABASE_URL) return { ok: false as const, error: "The schedule needs a person signed in to the Clara web app." };
    const [{ getDb }, schedule, { getTimezone }] = await Promise.all([
      import("../../shared/db/client"),
      import("../../shared/schedule"),
      import("../../shared/time"),
    ]);
    const db = await getDb();
    const show = (i: Awaited<ReturnType<typeof schedule.addItem>>) => ({
      id: i.id,
      kind: i.kind,
      title: i.title,
      note: i.note || undefined,
      startsAt: i.startsAt?.toISOString(),
      durationMinutes: i.startsAt ? i.durationMinutes : undefined,
      dueAt: i.dueAt?.toISOString(),
      done: i.doneAt !== null,
      state: i.runState ?? undefined,
      repeats: i.repeat ? repeatLabel(i.repeat) : undefined,
    });
    switch (input.action) {
      case "list": {
        const now = new Date();
        const items = await schedule.listItems(db, ownerId, now, new Date(now.getTime() + input.days * 86_400_000));
        return { ok: true as const, now: now.toISOString(), timezone: await getTimezone(db, ownerId), items: items.map(show) };
      }
      case "add": {
        const { kind, title, note, durationMinutes } = input;
        const parsed = schedule.ScheduleInputSchema.safeParse({
          kind,
          title,
          note,
          durationMinutes,
          startsAt: input.startsAt ?? null,
          dueAt: input.dueAt ?? null,
          prompt: input.prompt ?? null,
          repeat: input.repeat ?? null,
        });
        if (!parsed.success) return { ok: false as const, error: parsed.error.issues.map((i) => i.message).join(" ") };
        return { ok: true as const, item: show(await schedule.addItem(db, ownerId, parsed.data)) };
      }
      case "move":
        if (!input.id || !input.startsAt) return { ok: false as const, error: "move needs id and startsAt." };
        return (await schedule.moveItem(db, ownerId, input.id, new Date(input.startsAt)))
          ? { ok: true as const }
          : { ok: false as const, error: "No such item, or the work already started." };
      case "complete":
        if (!input.id) return { ok: false as const, error: "complete needs id." };
        return (await schedule.setDone(db, ownerId, input.id, true)) ? { ok: true as const } : { ok: false as const, error: "No such to do." };
      case "remove":
        if (!input.id) return { ok: false as const, error: "remove needs id." };
        return (await schedule.removeItem(db, ownerId, input.id)) ? { ok: true as const } : { ok: false as const, error: "No such item." };
    }
  },
});
