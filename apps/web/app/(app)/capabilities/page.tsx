import Link from "next/link";
import { describeCapabilities, type ConnectorStatus } from "@agent/lib/capabilities";
import { googleLink } from "@shared/connectors/google";
import { githubConnection } from "@shared/github-auth";
import { HATS } from "@shared/hats";
import { HatAvatar } from "@/components/clara/hat";
import { Card, Chip, PageTitle, Pill } from "@/components/clara/ui";
import { pageContext } from "@/lib/page";

export const metadata = { title: "Capabilities" };

const STATUS: Record<ConnectorStatus, string> = {
  ready: "Ready",
  "sign-in-on-first-use": "Signs in on first use",
  "needs-connecting": "Connect it",
  "not-available": "Not set up here",
};

/** What Clara can do for this person right now: the same report she reads herself. */
export default async function CapabilitiesPage() {
  const { user, db } = await pageContext();
  const [google, github] = await Promise.all([googleLink(db, user.userId), githubConnection(db, user.userId)]);
  const report = describeCapabilities({ env: process.env, signedIn: true, googleCovered: google.connectors, githubConnected: github.connected && github.canWrite });
  return (
    <div className="mx-auto flex max-w-250 flex-col gap-7 px-5 py-8 sm:px-10 sm:py-12">
      <div className="flex flex-col gap-1.5">
        <PageTitle>Capabilities</PageTitle>
        <span className="text-[15px] text-muted-foreground">What Clara can do for you right now. She reads this same list, so she won't claim more.</span>
      </div>
      <section className="flex flex-col gap-4">
        <h2 className="font-semibold text-[15px]">Hats and skills</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {HATS.filter((h) => h.target).map((h) => (
            <Card className="flex flex-col gap-3 p-5" key={h.id}>
              <Link className="group flex items-center gap-3" href={`/agents/${h.id}`}>
                <HatAvatar hat={h.id} size={44} />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-semibold text-[14px] group-hover:underline">{h.name}</span>
                  <span className="text-[13px] text-muted-foreground leading-[1.45]">{h.blurb}</span>
                </span>
              </Link>
              {h.skills.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {h.skills.map((s) => (
                    <Pill key={s}>{s}</Pill>
                  ))}
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="font-semibold text-[15px]">Files she can deliver</h2>
        <div className="flex flex-wrap gap-2">
          {report.deliverables.map((d) => (
            <Pill key={d}>{d}</Pill>
          ))}
        </div>
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="font-semibold text-[15px]">Apps</h2>
        <Card className="px-5 py-1">
          {report.connectors.map((c) => (
            <div className="flex items-center gap-4 border-line-soft border-t py-3.5 first:border-t-0" key={c.id}>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-semibold text-[14px]">{c.title}</span>
                <span className="text-[13px] text-muted-foreground">{c.summary}</span>
              </span>
              {c.status === "needs-connecting" ? (
                <Link className="rounded-full border border-line-pill px-3.5 py-1.5 font-semibold text-[12px] hover:border-primary" href={`/connections/${c.id}`}>
                  {STATUS[c.status]}
                </Link>
              ) : (
                <Chip tone={c.status === "ready" ? "sage" : "linen"}>{STATUS[c.status]}</Chip>
              )}
            </div>
          ))}
        </Card>
      </section>
    </div>
  );
}
