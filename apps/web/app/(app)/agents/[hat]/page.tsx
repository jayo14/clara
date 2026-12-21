import Link from "next/link";
import { notFound } from "next/navigation";
import { DELEGATION_LIMITS, SPECIALISTS, type SpecialistName } from "@agent/lib/contracts";
import { getHatPreferences, HAT_CEILINGS, hatById, MAX_HAT_INSTRUCTIONS } from "@shared/hats";
import { hatStats } from "@shared/tasks";
import { relativeTime } from "@shared/time";
import { Hat, HAT_BACKGROUNDS } from "@/components/clara/hat";
import { Card, LiveDot, Pill, primaryClass } from "@/components/clara/ui";
import { pageContext } from "@/lib/page";
import { cn } from "@/lib/utils";
import { EditHat } from "./edit-hat";

export async function generateMetadata({ params }: { readonly params: Promise<{ readonly hat: string }> }) {
  return { title: hatById((await params).hat)?.name ?? "Agent" };
}

const heading = "font-semibold text-[15px]";

export default async function AgentPage({ params, searchParams }: { readonly params: Promise<{ readonly hat: string }>; readonly searchParams: Promise<{ readonly edit?: string }> }) {
  const hat = hatById((await params).hat);
  if (!hat) notFound();
  const { user, db, timeZone, now } = await pageContext();
  const { target } = hat;
  const [stats, prefs] = target ? await Promise.all([hatStats(db, user.userId, target, now), getHatPreferences(db, user.userId, target)]) : [null, null];
  const tools = target && target in SPECIALISTS ? SPECIALISTS[target as SpecialistName].tools : [];
  const minutes = Math.round((prefs?.maxDurationMs ?? HAT_CEILINGS.maxDurationMs) / 60_000);
  const diff = stats ? stats.thisMonth - stats.lastMonth : 0;

  return (
    <div className="mx-auto flex max-w-250 flex-col gap-7 px-5 pt-8 pb-14 sm:px-10 sm:pt-10">
      <Link className="self-start text-[13px] text-muted-foreground hover:text-foreground" href="/agents">
        ← All agents
      </Link>
      <div className="flex flex-wrap items-center gap-8">
        <div className={cn("flex size-55 flex-none items-center justify-center rounded-full", HAT_BACKGROUNDS[hat.id])}>
          <Hat hat={hat.id} size={190} />
        </div>
        <div className="flex flex-[1_1_360px] flex-col gap-3">
          <span className="font-semibold text-[13px] text-primary">
            {target ? <LiveDot /> : null}
            {target ? "On duty" : "Coming soon"}
            {stats?.workingOn ? (
              <>
                {" · working on "}
                <Link className="hover:underline" href={`/s/${encodeURIComponent(stats.workingOn.sessionId)}`}>
                  {stats.workingOn.title}
                </Link>
              </>
            ) : null}
          </span>
          <h1 className="font-normal font-serif text-[48px] text-heading max-sm:text-[38px]">The {hat.name} hat</h1>
          <p className="text-[16px] text-ink-mid leading-[1.6]">{hat.about ?? `${hat.blurb} Clara doesn't wear this one for delegated work yet.`}</p>
          {target && prefs ? (
            <div className="mt-1 flex flex-wrap gap-2.5">
              <a className={cn(primaryClass, "px-5.5 py-3")} href={`/?hat=${hat.id}`}>
                Give her a {hat.id === "document" ? "document" : hat.id === "researcher" ? "research" : hat.id === "developer" ? "coding" : "specialist"} task
              </a>
              <EditHat
                ceilings={{ toolCalls: HAT_CEILINGS.maxToolCalls, minutes: HAT_CEILINGS.maxDurationMs / 60_000, instructions: MAX_HAT_INSTRUCTIONS }}
                hat={hat.id}
                initial={{ instructions: prefs.instructions, toolCalls: prefs.maxToolCalls, minutes: prefs.maxDurationMs === null ? null : minutes }}
              />
            </div>
          ) : null}
        </div>
      </div>
      {stats && prefs ? (
        <>
          <div className="flex flex-wrap gap-3.5">
            <Stat label="Tasks this month" note={`${diff > 0 ? "+" : ""}${diff} vs last month`} value={String(stats.thisMonth)} />
            <Stat label="Tool call ceiling" note="per assignment" value={String(prefs.maxToolCalls ?? DELEGATION_LIMITS.maxToolCalls)} />
            <Stat label="Time ceiling" note="per assignment" value={`${minutes} min`} />
            <Stat label="Verified on first pass" note="last 30 days" value={stats.verifiedPercent === null ? "None yet" : `${stats.verifiedPercent}%`} />
          </div>
          <div className="flex flex-wrap items-stretch gap-4.5">
            <Card className="flex flex-[1_1_380px] flex-col gap-3 p-5.5">
              <h2 className={heading}>Tasks finished per week</h2>
              <WeeklyChart values={stats.weekly} />
            </Card>
            <Card className="flex flex-[1_1_380px] flex-col gap-3.5 p-5.5">
              <h2 className={heading}>Skills</h2>
              <div className="flex flex-wrap gap-2">
                {hat.skills.length > 0 ? hat.skills.map((s) => <Pill key={s}>{s}</Pill>) : <span className="text-[13px] text-muted-foreground">Set for each task.</span>}
              </div>
              <h2 className={cn(heading, "mt-1.5")}>Tools</h2>
              <div className="flex flex-wrap gap-2">
                {tools.map((t) => (
                  <Pill className="font-mono text-[12.5px]" key={t}>
                    {t}
                  </Pill>
                ))}
              </div>
              <span className="text-[13px] text-muted-foreground leading-[1.5]">
                Can't spawn other agents. Anything external, like sending or publishing, still waits for your approval.
              </span>
            </Card>
          </div>
          <Card className="px-6 py-2">
            <h2 className={cn(heading, "pt-3.5 pb-1.5")}>Recent work</h2>
            {stats.recent.length === 0 ? <p className="border-line-soft border-t py-3.5 text-[14px] text-muted-foreground">Nothing yet.</p> : null}
            {stats.recent.map((r) => (
              <Link className="group flex items-center gap-3 border-line-soft border-t py-3.5" href={`/s/${encodeURIComponent(r.sessionId)}`} key={r.id}>
                <span className="min-w-0 flex-1 truncate font-medium text-[14px] group-hover:underline">{r.title}</span>
                <span className="text-[12px] text-muted-foreground">{r.status === "running" ? "Working now" : relativeTime(r.at, now, timeZone)}</span>
              </Link>
            ))}
          </Card>
        </>
      ) : null}
    </div>
  );
}

function Stat({ value, label, note }: { readonly value: string; readonly label: string; readonly note: string }) {
  return (
    <Card className="flex flex-[1_1_150px] flex-col gap-1 rounded-[22px] p-4.5">
      <span className="font-serif text-[30px] text-primary">{value}</span>
      <span className="font-semibold text-[13px]">{label}</span>
      <span className="text-[12px] text-muted-foreground">{note}</span>
    </Card>
  );
}

function WeeklyChart({ values }: { readonly values: readonly number[] }) {
  const top = Math.max(1, ...values);
  return (
    <svg aria-label={`Bar chart: ${values.join(", ")} tasks over ${values.length} weeks`} role="img" viewBox="0 0 280 140" width="100%">
      {values.map((v, i) => {
        const height = v === 0 ? 2 : Math.max(6, Math.round((v / top) * 84));
        const x = 12 + i * 46;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: weeks keep their place
          <g key={i}>
            <title>{`${v} finished`}</title>
            <rect fill={i === values.length - 1 ? "#1F4D36" : "#B9CDBB"} height={height} rx={Math.min(8, height / 2)} width="26" x={x} y={110 - height} />
            <text fill="#6B6757" fontSize="11" textAnchor="middle" x={x + 13} y="132">
              W{i + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
