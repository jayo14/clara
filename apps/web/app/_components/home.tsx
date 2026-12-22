"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { RepoSummary } from "@shared/github";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { HAT_LABELS, Hat, HatAvatar, type HatName } from "@/components/clara/hat";
import { Icon } from "@/components/clara/icons";
import { Card, Label, LiveDot, PillButton, pillClass } from "@/components/clara/ui";
import { cn } from "@/lib/utils";
import { AttachButton, Composer, type ComposerHandle } from "./composer";
import type { Attachment } from "./session";

export interface HomeData {
  readonly greeting: string;
  /** What Clara asks about, given the person's autonomy level. */
  readonly asks: string;
  readonly waiting: readonly { id: string; label: string; hat: HatName }[];
  readonly working: readonly { id: string; label: string; hat: HatName }[];
  readonly github: boolean;
  readonly prompt?: string;
  readonly hat?: { readonly id: HatName; readonly target: string };
  readonly project?: { readonly id: string; readonly name: string };
}

export interface HomeOptions {
  readonly repo?: string;
  readonly hat?: string;
}

const IDEAS: readonly { label: string; prompt: string }[] = [
  { label: "Research competitors", prompt: "Research the main competitors of " },
  { label: "Fix critical bugs", prompt: "Review the repository, find the critical bugs and fix them on a branch. Don't touch main." },
  { label: "Summarize my documents", prompt: "Summarize these documents: " },
  { label: "Plan my week", prompt: "Look at my calendar and plan my week." },
  { label: "Build an investor deck", prompt: "Build an investor deck for " },
];

const WARDROBE: readonly HatName[] = ["researcher", "developer", "document", "designer", "specialist"];
const LAST_REPO = "clara:repo";

export function Home({ data, needsKey, onSend, onTyping }: { readonly data: HomeData; readonly needsKey: boolean; readonly onSend: (message: { text: string; files: readonly Attachment[] }, options: HomeOptions) => Promise<void>; readonly onTyping: (typing: boolean) => void }) {
  const composer = useRef<ComposerHandle | null>(null);
  const [repo, setRepo] = useState<string>();
  const [hat, setHat] = useState(data.hat);
  useEffect(() => {
    if (data.github) setRepo(localStorage.getItem(LAST_REPO) ?? undefined);
  }, [data.github]);
  const pickRepo = (next: string | undefined) => {
    setRepo(next);
    if (next) localStorage.setItem(LAST_REPO, next);
    else localStorage.removeItem(LAST_REPO);
  };
  return (
    <div className="mx-auto flex max-w-206 flex-col items-center gap-7 px-5 pt-10 pb-12 sm:px-8 lg:pt-18">
      <div className="flex flex-col items-center gap-2.5">
        <div className="flex size-27.5 items-center justify-center rounded-full bg-hat-clara">
          <Hat hat="clara" size={92} />
        </div>
        <h1 className="text-center font-normal font-serif text-[36px] sm:text-[46px]">{data.greeting}</h1>
        <p className="text-center text-[16px] text-muted-foreground">Give Clara an objective. She'll put on the right hats to get it done.</p>
        {data.project ? (
          <p className="text-[14px] text-ink-dim">
            In project{" "}
            <Link className="font-medium underline decoration-line-strong underline-offset-3" href={`/projects/${encodeURIComponent(data.project.id)}`}>
              {data.project.name}
            </Link>
          </p>
        ) : null}
        {needsKey ? (
          <p className="rounded-full bg-honey px-4 py-2 text-[13.5px] text-honey-ink">
            <Link className="font-semibold underline underline-offset-3" href="/settings/keys">
              Add an API key
            </Link>{" "}
            so Clara can run on your own account.
          </p>
        ) : null}
      </div>
      <Composer handle={composer} initial={data.prompt} onSend={(m) => onSend(m, { repo, hat: hat?.target })} onTyping={onTyping} placeholder="What do you want accomplished?" rows={3} size="home">
        <AttachButton />
        <Link className={cn(pillClass, "hover:border-primary")} href="/settings/autonomy">
          <Icon name="shield" size={15} />
          {data.asks}
        </Link>
        {data.github ? <RepoPill onPick={pickRepo} repo={repo} /> : null}
        {hat ? (
          <PillButton aria-label={`Don't use the ${HAT_LABELS[hat.id]} hat`} onClick={() => setHat(undefined)}>
            {HAT_LABELS[hat.id]} hat
            <Icon name="close" size={13} />
          </PillButton>
        ) : null}
      </Composer>
      <div className="flex flex-wrap justify-center gap-2.5">
        {IDEAS.map((idea) => (
          <PillButton key={idea.label} onClick={() => composer.current?.fill(idea.prompt)}>
            {idea.label}
          </PillButton>
        ))}
      </div>
      {data.waiting.length + data.working.length > 0 ? (
        <div className="mt-3 flex w-full flex-wrap gap-3.5">
          {data.waiting.map((t) => (
            <TaskCard key={t.id} task={t} waiting />
          ))}
          {data.working.map((t) => (
            <TaskCard key={t.id} task={t} />
          ))}
        </div>
      ) : null}
      <div className="mt-2 flex w-full flex-col items-center gap-3">
        <Label>Clara's wardrobe</Label>
        <div className="flex flex-wrap justify-center gap-2">
          {WARDROBE.map((h) => (
            <Link className="flex w-21 flex-col items-center gap-1.5" href="/agents" key={h}>
              <HatAvatar hat={h} size={60} />
              <span className="font-medium text-[12px] text-ink-dim">{HAT_LABELS[h]}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

function TaskCard({ task, waiting = false }: { readonly task: HomeData["waiting"][number]; readonly waiting?: boolean }) {
  return (
    <Link className="min-w-0 flex-[1_1_300px]" href={`/s/${encodeURIComponent(task.id)}`}>
      <Card className={cn("flex items-center gap-3.5 rounded-[22px] p-4.5 hover:border-primary", waiting && "border-honey-line bg-honey")}>
        <HatAvatar hat={task.hat} size={44} />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className={cn("font-semibold text-[12px]", waiting ? "text-honey-ink" : "text-primary")}>
            {waiting ? null : <LiveDot />}
            {waiting ? "Needs your approval" : "Working now"}
          </span>
          <span className="truncate font-semibold text-[14px]">{task.label}</span>
        </span>
      </Card>
    </Link>
  );
}

function RepoPill({ repo, onPick }: { readonly repo: string | undefined; readonly onPick: (repo: string | undefined) => void }) {
  const [repos, setRepos] = useState<readonly RepoSummary[] | string>();
  const load = async () => {
    if (Array.isArray(repos)) return;
    const res = await fetch("/api/connections/github/repos").catch(() => null);
    const body = (await res?.json().catch(() => null)) as { repos?: RepoSummary[]; error?: string } | null;
    setRepos(body?.repos ?? body?.error ?? "GitHub didn't answer. Try again.");
  };
  return (
    <DropdownMenu onOpenChange={(open) => open && void load()}>
      <DropdownMenuTrigger asChild>
        <PillButton className="max-w-60">
          <span className="truncate">{repo ?? "Any repository"}</span>
        </PillButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-72 min-w-60">
        <DropdownMenuItem onSelect={() => onPick(undefined)}>Any repository</DropdownMenuItem>
        {typeof repos === "string" || repos === undefined ? (
          <p className="px-2 py-1.5 text-[13px] text-muted-foreground">{repos ?? "Loading your repositories…"}</p>
        ) : (
          repos.map((r) => (
            <DropdownMenuItem key={r.full_name} onSelect={() => onPick(r.full_name)}>
              {r.full_name}
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
