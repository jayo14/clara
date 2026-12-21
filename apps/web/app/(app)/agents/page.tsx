import Link from "next/link";
import { HATS, type HatInfo } from "@shared/hats";
import { Hat, HAT_BACKGROUNDS } from "@/components/clara/hat";
import { LiveDot } from "@/components/clara/ui";
import { pageContext } from "@/lib/page";
import { cn } from "@/lib/utils";

export const metadata = { title: "Agents" };

export default async function AgentsPage() {
  await pageContext();
  return (
    <div className="mx-auto flex max-w-295 flex-col gap-8 px-5 pt-8 pb-14 sm:px-10 sm:pt-12">
      <div className="flex flex-wrap items-center gap-6 rounded-[32px] bg-hat-clara px-9 py-7">
        <div className="flex flex-[1_1_360px] flex-col gap-2.5">
          <h1 className="font-normal font-serif text-[42px] text-heading leading-[1.1]">One Clara, many hats</h1>
          <p className="max-w-130 text-[#2F4A3A] text-[16px] leading-[1.55]">
            Clara is a single orchestrator. When a task needs a specialty, she puts on the right hat, does the work and reports back. You only ever talk to Clara.
          </p>
        </div>
        <Hat hat="clara" size={180} />
      </div>
      <Wardrobe hats={HATS.filter((h) => h.target)} title="On duty" />
      <Wardrobe hats={HATS.filter((h) => !h.target)} title="Still in the wardrobe" />
    </div>
  );
}

function Wardrobe({ title, hats }: { readonly title: string; readonly hats: readonly HatInfo[] }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-semibold text-[15px]">{title}</h2>
      <div className="grid gap-4.5 md:grid-cols-2">
        {hats.map((hat) => (
          <HatCard hat={hat} key={hat.id} />
        ))}
      </div>
    </section>
  );
}

function HatCard({ hat }: { readonly hat: HatInfo }) {
  const onDuty = hat.target !== undefined;
  return (
    <Link
      className={cn("flex flex-col gap-3.5 rounded-[28px] border bg-card px-3.5 pt-3.5 pb-5 hover:border-primary", !onDuty && "border-[#D9D2BD] border-dashed")}
      href={`/agents/${hat.id}`}
    >
      <div className={cn("flex h-42.5 items-center justify-center rounded-[22px]", HAT_BACKGROUNDS[hat.id], !onDuty && "opacity-80")}>
        <Hat hat={hat.id} size={150} />
      </div>
      <div className="flex flex-col gap-2 px-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-normal font-serif text-[24px]">{hat.name}</h3>
          {onDuty ? (
            <span className="rounded-full bg-sage px-2.5 py-1 font-semibold text-[12px] text-primary">
              <LiveDot className="size-1.5" />
              On duty
            </span>
          ) : (
            <span className="rounded-full bg-linen px-2.5 py-1 font-semibold text-[12px] text-muted-foreground">Coming soon</span>
          )}
        </div>
        <span className="text-[14px] text-ink-dim leading-[1.5]">{hat.blurb}</span>
        {hat.toolsLabel ? <span className="font-mono text-[12px] text-muted-foreground">{hat.toolsLabel}</span> : null}
      </div>
    </Link>
  );
}
