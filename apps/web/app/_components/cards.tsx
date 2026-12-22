"use client";

import type { Interaction } from "eve/react";
import type { ReactNode } from "react";
import { useState } from "react";
import type { Check } from "@shared/artifacts/present";
import { HAT_LABELS, HatAvatar, type HatName } from "@/components/clara/hat";
import { Icon } from "@/components/clara/icons";
import { Card, Dot, Label, LiveDot } from "@/components/clara/ui";
import type { ArtifactView } from "@/lib/artifacts";
import { describeAsk } from "@/lib/activity";
import { type RunView, surfaceFor } from "@/lib/work-types";
import { cn } from "@/lib/utils";
import { useTask } from "./session";

/* The cards a conversation is made of. `wide` is the task view, `narrow` the column beside the work. */

export type Size = "wide" | "narrow";

export interface HatRow {
  key: string;
  hat: HatName;
  title: string;
  detail: string;
  state: "done" | "working" | "waiting" | "failed";
}

const RUN_STATES: Record<RunView["status"], HatRow["state"]> = { waiting: "waiting", running: "working", completed: "done", failed: "failed", blocked: "failed", stopped: "failed" };

const firstSentence = (s: string) => s.replace(/\s+/g, " ").trim().match(/^.{1,140}?(?:[.!?](?=\s|$)|$)/)?.[0].replace(/\.$/, "") ?? `${s.slice(0, 137)}…`;

export function runRow(run: RunView, size: Size): HatRow {
  const state = RUN_STATES[run.status];
  const role = run.target === "specialist" && run.role ? ` · ${run.role}` : "";
  return {
    key: run.id,
    hat: run.hat,
    title: size === "wide" ? `${HAT_LABELS[run.hat]} hat${role}` : `${HAT_LABELS[run.hat]}${role}`,
    detail: run.summary ? firstSentence(run.summary) : run.title,
    state,
  };
}

function RowState({ state, size }: { readonly state: HatRow["state"]; readonly size: number }) {
  if (state === "done") {
    return (
      <span className="flex-none text-primary">
        <Icon name="check" size={size} weight={2} />
        <span className="sr-only">Done</span>
      </span>
    );
  }
  if (state === "working") {
    return (
      <span className="flex-none">
        <LiveDot className="mr-1" />
        <span className="sr-only">Working</span>
      </span>
    );
  }
  return <span className={cn("flex-none text-[12px]", state === "failed" ? "text-rose-ink" : "text-muted-foreground")}>{state === "failed" ? "Not finished" : "Waiting"}</span>;
}

export function HatsCard({ label, rows, size }: { readonly label: string; readonly rows: readonly HatRow[]; readonly size: Size }) {
  if (size === "wide") {
    return (
      <Card className="flex-none overflow-hidden rounded-[22px]">
        <div className="px-4 py-3 font-semibold text-[12px] text-label">{label}</div>
        {rows.map((row) => (
          <div className="flex items-center gap-3 border-line-soft border-t px-4 py-3" key={row.key}>
            <HatAvatar hat={row.hat} size={34} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-semibold text-[14px]">{row.title}</span>
              <span className="text-[13px] text-muted-foreground">{row.detail}</span>
            </span>
            <RowState size={18} state={row.state} />
          </div>
        ))}
      </Card>
    );
  }
  return (
    <Card className="flex-none rounded-[20px] px-4 pt-3 pb-1">
      <Label className="block pb-2">{label}</Label>
      {rows.map((row) => (
        <div className="flex items-center gap-2.5 border-line-soft border-t py-2.25" key={row.key}>
          <HatAvatar hat={row.hat} size={28} />
          <span className="flex min-w-0 flex-1 flex-col text-[13px] leading-[1.35]">
            <b className="font-bold">{row.title}</b>
            <span className="text-muted-foreground">{row.detail}</span>
          </span>
          <RowState size={16} state={row.state} />
        </div>
      ))}
    </Card>
  );
}

export function ChecksCard({ title, checks }: { readonly title: string; readonly checks: readonly Check[] }) {
  if (checks.length === 0) return null;
  return (
    <Card className="flex flex-none flex-col gap-1.75 rounded-[20px] px-4 py-3.5">
      <Label>{title}</Label>
      {checks.map((c) => (
        <span className={cn("text-[13px]", !c.ok && "text-honey-ink")} key={c.text}>
          {c.ok ? <b className="text-primary">✓</b> : <Dot className="mx-px text-honey-dot" />} {c.text}
        </span>
      ))}
    </Card>
  );
}

/** A comment the person left on the work, with the answer it got. */
export function CommentCard({ on, body, reply, hat }: { readonly on: string; readonly body: string; readonly reply?: string; readonly hat: HatName }) {
  const { person } = useTask();
  return (
    <Card className="flex flex-none flex-col gap-2.5 rounded-[20px] px-4 py-3.5">
      <Label>Comment on {on}</Label>
      <div className="flex gap-2.5">
        <span className="flex size-7 flex-none items-center justify-center rounded-full bg-primary font-semibold text-[10.5px] text-background">{person.initials}</span>
        <span className="min-w-0 whitespace-pre-wrap text-[13px] leading-[1.45]">
          <b>{person.name.split(" ")[0]}</b>
          <br />
          {body}
        </span>
      </div>
      {reply ? (
        <div className="flex gap-2.5">
          <HatAvatar hat={hat} size={26} />
          <span className="min-w-0 whitespace-pre-wrap text-[13px] leading-[1.45]">
            <b>{hat === "designer" ? "Designer hat" : HAT_LABELS[hat]}</b>
            <br />
            {reply}
          </span>
        </div>
      ) : null}
    </Card>
  );
}

/** A file Clara delivered: opens in the view made for it. */
export function FileCard({ file, size }: { readonly file: ArtifactView; readonly size: Size }) {
  const { show } = useTask();
  return (
    <button
      className={cn("flex w-full flex-none items-center gap-3 border bg-card text-left hover:border-primary", size === "wide" ? "rounded-[22px] px-4 py-3" : "rounded-[20px] px-3.5 py-2.75")}
      onClick={() => show(surfaceFor(file.format), file.id)}
      type="button"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold text-[14px]">{file.name}</span>
        <span className="text-[12.5px] text-muted-foreground">
          {file.summary}
          {file.version > 1 ? ` · version ${file.version}` : ""}
          {file.warnings.length > 0 ? ` · ${file.warnings.length} to look at` : ""}
        </span>
      </span>
      <span className="rounded-full bg-sage px-2 py-0.75 font-bold text-[11px] text-primary uppercase">{file.format}</span>
    </button>
  );
}

/** An approval. Nothing happens until the person answers, and the server checks who answered. */
export function ApprovalCard({ ask, size, extra }: { readonly ask: Interaction; readonly size: Size; /** One more choice beside the answers, such as taking over the computer. */ readonly extra?: (approve: () => Promise<void>) => ReactNode }) {
  const { work, view, show, canRespond, answer } = useTask();
  const [sent, setSent] = useState(false);
  const { title, detail, command, review } = describeAsk(ask, work.changes);
  const options = ask.request.options ?? [];
  const deny = options.find((o) => o.style === "danger") ?? options.find((o) => /deny|stop|no\b/i.test(o.id));
  const allow = options.filter((o) => o !== deny);
  const busy = sent || ask.answer !== undefined || !canRespond(ask.interactionId);
  const respond = async (optionId: string) => {
    setSent(true);
    await answer([{ interactionId: ask.interactionId, optionId }]).finally(() => setSent(false));
  };
  const wide = size === "wide";
  const button = wide ? "min-h-11 rounded-full py-2.75 text-[14px]" : "box-border rounded-full py-2 text-[13px]";
  const canReview = review === "run" || review === "computer" ? view !== review : review === "code" && work.changes.length > 0 && view !== "code";
  return (
    <section aria-label={title} className={cn("flex flex-none flex-col border border-honey-line bg-honey", wide ? "gap-3.5 rounded-[22px] p-5" : "gap-2.5 rounded-[20px] px-4 py-3.5")}>
      <span className={cn(wide ? "font-semibold text-[#3B2A08] text-[15px]" : "font-bold text-[14px]")}>{title}</span>
      {command ? (
        <div className="overflow-x-auto whitespace-pre-wrap break-words rounded-[12px] border border-honey-line bg-[#FFF9EA] px-3.5 py-3 font-mono text-[#3B2A08] text-[12.5px]">{detail}</div>
      ) : (
        <span className="break-words text-[#5C4A1E] text-[13px] leading-[1.45]">{detail}</span>
      )}
      <div className={cn("flex flex-wrap", wide ? "gap-2.5" : "gap-2")}>
        {allow.map((o, i) => (
          <button
            className={cn(button, i === 0 ? cn("bg-primary font-semibold text-white hover:bg-primary/90", wide ? "px-5.5" : "border border-primary px-3.75") : cn("border border-line-pill bg-card font-medium hover:border-primary", wide ? "px-5" : "px-3.75"), "disabled:opacity-60")}
            disabled={busy}
            key={o.id}
            onClick={() => void respond(o.id)}
            type="button"
          >
            {/^(yes|allow)$/i.test(o.label) ? "Approve" : o.label}
          </button>
        ))}
        {canReview && review ? (
          <button className={cn(button, "border border-line-pill bg-card hover:border-primary", wide ? "px-5 font-medium" : "px-3.75 font-semibold")} onClick={() => show(review)} type="button">
            {review === "code" ? "Review diff" : review === "run" ? "See the plan" : "Watch"}
          </button>
        ) : null}
        {extra && allow[0] ? extra(() => respond(allow[0]?.id ?? "")) : null}
        {deny ? (
          <button className={cn("rounded-full text-rose-ink hover:bg-[#F3E2BB] disabled:opacity-60", wide ? "min-h-11 px-4 py-2.75 font-medium text-[14px]" : "px-1.5 py-2 font-semibold text-[13px]")} disabled={busy} onClick={() => void respond(deny.id)} type="button">
            {/^no$/i.test(deny.label) ? "Deny" : deny.label}
          </button>
        ) : null}
      </div>
    </section>
  );
}

/** A quiet note between messages. */
export function Note({ children, className }: { readonly children: ReactNode; readonly className?: string }) {
  return <div className={cn("flex-none pl-0.5 text-[12.5px] text-muted-foreground leading-[1.45]", className)}>{children}</div>;
}
