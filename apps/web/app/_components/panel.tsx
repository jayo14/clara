"use client";

import { useState } from "react";
import { HAT_LABELS, HatAvatar, type HatName } from "@/components/clara/hat";
import { Card, Dot, LiveDot } from "@/components/clara/ui";
import { callLines, messagesOfRun } from "@/lib/activity";
import { surfaceFor } from "@/lib/work-types";
import { cn } from "@/lib/utils";
import { PatchLines, patchRows } from "./patch";
import { useTask } from "./session";
import { Steps } from "./steps";

const TABS = ["Live", "Plan", "Files"] as const;

/** Beside the conversation: what the current hat is doing, the plan, and what came out of it. */
export function Panel() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Live");
  return (
    <Card className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto rounded-[28px] p-5">
      <div className="flex gap-1.5" role="tablist">
        {TABS.map((t) => (
          <button aria-selected={t === tab} className={cn("rounded-full px-3.5 py-1.75 text-[13px]", t === tab ? "bg-primary font-semibold text-white" : "text-ink-dim hover:bg-linen")} key={t} onClick={() => setTab(t)} role="tab" type="button">
            {t}
          </button>
        ))}
      </div>
      {tab === "Live" ? <Live /> : tab === "Plan" ? <Plan /> : <Files />}
    </Card>
  );
}

const LINES = 7;

function Live() {
  const task = useTask();
  const [every, setEvery] = useState(false);
  const { runs, changes } = task.work;
  const run = runs.findLast((r) => r.status === "running") ?? runs.findLast((r) => r.status !== "waiting" && r.status !== "blocked");
  const hat: HatName = run?.hat ?? "clara";
  const messages = run ? messagesOfRun(task.agents, run) : task.messages;
  const calls = callLines(messages);
  const working = run ? run.status === "running" : task.busy;
  const waiting = task.asks.some((a) => a.request.kind === "approval");
  const log = calls.flatMap((c) => [{ key: c.callId, text: c.verb === "Bash" ? `$ ${c.target}` : `${c.verb} ${c.target}`.trim() }, ...c.output.map((text, i) => ({ key: `${c.callId}-${i}`, text }))]).slice(-LINES);
  const change = changes[0];
  const file = change?.files.find((f) => f.patch);
  const lines = file?.patch ? patchRows(file.patch).filter((r) => r.kind !== "same").slice(0, 8) : [];
  return (
    <>
      <div className="flex items-center gap-2.5">
        <HatAvatar hat={hat} size={44} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold text-[14px]">{hat === "clara" ? "Clara" : `${HAT_LABELS[hat]} hat`}</span>
          <span className="text-[12px] text-primary">
            <LiveDot />
            {working ? (run ? run.title : "Working") : waiting ? (run ? "Finished · waiting for you" : "Waiting for you") : "Finished · idle"}
          </span>
        </span>
      </div>
      {log.length > 0 || waiting ? (
        <div className="flex-none overflow-hidden break-words rounded-[20px] bg-terminal p-4 font-mono text-[12.5px] text-terminal-ink leading-[1.75]">
          {log.map((l, i) => (
            <div className={cn(l.text.startsWith("$") && "text-[#7FA58B]")} key={l.key}>
              {l.text}
            </div>
          ))}
          {waiting ? (
            <div className="text-[#E8C56B]">
              ⏸ waiting for approval<span className="animate-caret motion-reduce:animate-none">▍</span>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="text-[13px] text-muted-foreground leading-[1.5]">{working ? "Nothing has run yet. Commands and files show here as they happen." : "No commands were needed for this."}</p>
      )}
      {file && lines.length > 0 ? (
        <button className="flex-none overflow-hidden rounded-[20px] border text-left hover:border-primary" onClick={() => task.show("code")} type="button">
          <span className="block truncate bg-linen px-3.5 py-2.5 font-semibold text-[12px] text-ink-dim">{file.path}</span>
          <PatchLines rows={lines} />
        </button>
      ) : null}
      {run ? (
        <div className="flex flex-col gap-2">
          <div className="flex justify-between text-[13px]">
            <span className="font-semibold">Tool calls</span>
            <span className="text-muted-foreground">
              {calls.length} of {run.maxToolCalls}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-[9px] bg-line-soft">
            <div className="h-2 rounded-[9px] bg-primary" style={{ width: `${Math.min(100, (calls.length / run.maxToolCalls) * 100)}%` }} />
          </div>
        </div>
      ) : null}
      {calls.length > 0 ? (
        <>
          <button aria-expanded={every} className="self-start text-[12.5px] text-muted-foreground underline decoration-line-strong underline-offset-3 hover:text-foreground" onClick={() => setEvery(!every)} type="button">
            {every ? "Hide the steps" : "Show every step"}
          </button>
          {every ? <Steps messages={messages} view={run ? undefined : task.session} /> : null}
        </>
      ) : null}
    </>
  );
}

function Plan() {
  const { work } = useTask();
  const steps = work.task?.plan?.steps ?? [];
  if (steps.length === 0) return <p className="text-[13px] text-muted-foreground leading-[1.5]">Clara writes a plan here when a task takes several steps.</p>;
  return (
    <ol className="flex flex-col">
      {steps.map((s) => (
        <PlanStep key={s.id} label={s.title} state={s.status === "in_progress" ? "active" : s.status === "done" ? "done" : s.status === "failed" ? "failed" : "pending"} struck={s.status === "skipped"} />
      ))}
    </ol>
  );
}

/** One line of a plan: ✓ done, ● now, ○ to come. */
export function PlanStep({ label, state, struck = false }: { readonly label: string; readonly state: "done" | "active" | "failed" | "pending"; readonly struck?: boolean }) {
  return (
    <li className={cn("flex gap-2.25 py-1.25 text-[13px]", state === "active" && "font-semibold", state === "pending" && "text-faint", state === "failed" && "text-rose-ink")}>
      {state === "done" ? <b className="text-primary">✓</b> : state === "active" ? <Dot className="mx-px self-center text-honey-dot" /> : state === "failed" ? <b>✕</b> : <Dot className="mx-px self-center" hollow />}
      <span className={cn("min-w-0", struck && "line-through")}>{label}</span>
      <span className="sr-only">{struck ? "skipped" : { done: "done", active: "in progress", failed: "failed", pending: "to come" }[state]}</span>
    </li>
  );
}

function Files() {
  const { work, show } = useTask();
  const rows = [
    ...work.files.map((f) => ({ key: f.id, name: f.name, detail: f.summary, open: () => show(surfaceFor(f.format), f.id) })),
    ...work.changes.map((c) => ({ key: c.repo, name: c.repo, detail: `${c.files.length} ${c.files.length === 1 ? "file" : "files"} changed on ${c.branch}`, open: () => show("code") })),
    ...(work.frames > 0 ? [{ key: "design", name: "Design canvas", detail: `${work.frames} ${work.frames === 1 ? "frame" : "frames"}`, open: () => show("design") }] : []),
  ];
  if (rows.length === 0) return <p className="text-[13px] text-muted-foreground leading-[1.5]">Files, code changes and designs from this task show here.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r) => (
        <li key={r.key}>
          <button className="flex w-full flex-col gap-0.5 rounded-[16px] border px-3.5 py-2.75 text-left hover:border-primary" onClick={r.open} type="button">
            <span className="max-w-full truncate font-semibold text-[13.5px]">{r.name}</span>
            <span className="text-[12px] text-muted-foreground">{r.detail}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
