"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { type App, APP_GROUPS, type AppGroup, APPS, appById } from "@shared/connectors/apps";
import type { AppStatus } from "@shared/connectors/status";
import { AppBadge, ClaraTimes } from "@/components/clara/app-badge";
import { PageTitle, PillButton } from "@/components/clara/ui";
import { cn } from "@/lib/utils";
import { RequestConnector } from "./request-connector";

const GROUPS = Object.keys(APP_GROUPS) as AppGroup[];
export const smallButton =
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-line-pill bg-card px-4.5 py-2.25 font-semibold text-[13.5px] hover:border-primary disabled:opacity-60";

export function ConnectionsView({ statuses, requested }: { readonly statuses: readonly AppStatus[]; readonly requested: readonly string[] }) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<AppGroup>();
  const byId = useMemo(() => new Map(statuses.map((s) => [s.id, s])), [statuses]);
  const connected = statuses.filter((s) => s.state !== null);
  const wanted = query.trim().toLowerCase();
  const matches = (a: App) => !wanted || `${a.name} ${a.blurb} ${APP_GROUPS[a.group].title}`.toLowerCase().includes(wanted);
  const groups = GROUPS.filter((g) => !group || g === group)
    .map((g) => ({ id: g, apps: APPS.filter((a) => a.group === g && matches(a)) }))
    .filter((g) => g.apps.length > 0);

  return (
    <div className="mx-auto flex max-w-295 flex-col gap-7 px-5 pt-8 pb-14 sm:px-10 sm:pt-12">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex flex-[1_1_360px] flex-col gap-2">
          <PageTitle className="text-[42px]">Connections</PageTitle>
          <span className="max-w-140 text-[15px] text-muted-foreground leading-[1.5]">
            Apps Clara can work in. Each one is a set of permissions you control, and anything that reaches other people asks you first.
          </span>
        </div>
        <RequestConnector requested={requested} />
      </div>
      <label className="flex items-center rounded-full border bg-card px-4.5 py-1.5 focus-within:border-ring focus-within:ring-4 focus-within:ring-ring/12">
        <span className="sr-only">Search apps</span>
        <input
          className="box-content min-h-10 flex-1 bg-transparent px-0.5 py-px text-[15px] outline-none"
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search apps"
          type="search"
          value={query}
        />
      </label>
      {connected.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold text-[15px]">Connected · {connected.length}</h2>
          <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {connected.map((s) => {
              const app = appById(s.id);
              return app ? <ConnectedCard app={app} key={s.id} status={s} /> : null;
            })}
          </div>
        </section>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <PillButton aria-pressed={!group} className={cn(!group && "border-primary bg-primary text-white")} onClick={() => setGroup(undefined)}>
          All · {APPS.length}
        </PillButton>
        {GROUPS.map((g) => (
          <PillButton aria-pressed={group === g} className={cn(group === g && "border-primary bg-primary text-white")} key={g} onClick={() => setGroup(g)}>
            {APP_GROUPS[g].filter}
          </PillButton>
        ))}
      </div>
      {groups.length === 0 ? <p className="rounded-[24px] border bg-card p-6 text-center text-[14px] text-muted-foreground">No app matches that. You can request it above.</p> : null}
      {groups.map((g) => (
        <section className="flex flex-col gap-3" key={g.id}>
          <h2 className="font-semibold text-[15px]">{APP_GROUPS[g.id].title}</h2>
          <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {g.apps.map((app) => {
              const state = byId.get(app.id)?.state;
              return (
                <div className="flex min-w-0 items-center gap-3.5 rounded-[24px] border bg-card p-4 transition-colors hover:border-line-strong" key={app.id}>
                  <AppBadge app={app} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="font-semibold text-[14.5px]">{app.name}</span>
                    <span className="text-[12.5px] text-muted-foreground leading-[1.4]">{app.blurb}</span>
                  </span>
                  <Link className={smallButton} href={`/connections/${app.id}`} scroll={false}>
                    {state === "connected" ? "Manage" : state === "reconnect" ? "Reconnect" : "Connect"}
                    <span className="sr-only"> {app.name}</span>
                  </Link>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function ConnectedCard({ app, status }: { readonly app: App; readonly status: AppStatus }) {
  const expired = status.state === "reconnect";
  return (
    <Link
      className={cn("flex min-w-0 flex-col gap-3.5 rounded-[26px] border bg-card p-4.5 transition-colors hover:border-line-strong", expired && "border-honey-line bg-honey")}
      href={`/connections/${app.id}`}
      scroll={false}
    >
      <span className="flex items-center justify-between gap-2">
        <ClaraTimes app={app} />
        <span className={cn("whitespace-nowrap rounded-full px-2.5 py-1 font-semibold text-[12px]", expired ? "bg-honey text-honey-ink" : "bg-sage text-primary")}>
          <span className={cn("mr-1.5 inline-block size-1.5 rounded-full", expired ? "bg-honey-dot" : "animate-live bg-live motion-reduce:animate-none")} />
          {expired ? "Reconnect" : "Connected"}
        </span>
      </span>
      <span className="flex flex-col gap-0.75">
        <span className="font-serif text-[21px]">Clara × {app.name}</span>
        <span className="text-[13px] text-ink-mid leading-[1.45]">{status.note}</span>
      </span>
    </Link>
  );
}
