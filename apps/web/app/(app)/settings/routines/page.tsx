import { getDb } from "@shared/db/client";
import { pushTopic } from "@shared/notifications";
import { ROUTINE_IDS, ROUTINES } from "@shared/routines";
import { activeRoutines } from "@shared/schedule";
import { getTimezone, zonedParts } from "@shared/time";
import { requireUser } from "@/lib/server";
import { PhoneCard, RoutineCard } from "./routine-cards";

export const metadata = { title: "Routines" };

export default async function RoutinesPage() {
  const user = await requireUser();
  const db = await getDb();
  const [active, topic, timeZone] = await Promise.all([activeRoutines(db, user.userId), pushTopic(db, user.userId), getTimezone(db, user.userId)]);
  const when = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long", hour: "numeric", minute: "2-digit" });
  return (
    <div className="flex flex-col gap-6">
      <div className="space-y-2">
        <h2 className="font-serif text-[26px]">Routines</h2>
        <p className="text-muted-foreground text-sm">
          Work Clara starts by herself. She reads and drafts, and asks you before anything is sent, booked or deleted. For anything else that repeats, ask her in a chat, or add it in Schedules.
        </p>
      </div>
      {ROUTINE_IDS.map((id) => {
        const { title, about, defaults } = ROUTINES[id];
        const item = active[id];
        const at = item?.startsAt ? zonedParts(item.startsAt, timeZone) : null;
        return (
          <RoutineCard
            about={about}
            id={id}
            key={id}
            next={item?.startsAt ? when.format(item.startsAt) : null}
            note={item?.note ?? ""}
            repeat={item?.repeat ?? defaults.repeat}
            time={at ? { hour: at.hour, minute: at.minute } : { hour: defaults.hour, minute: defaults.minute }}
            title={title}
            weekday={at?.weekday ?? 5}
          />
        );
      })}
      <PhoneCard topic={topic} />
    </div>
  );
}
