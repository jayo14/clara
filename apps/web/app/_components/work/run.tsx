"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import type { HatId } from "@shared/hats";
import { HAT_LABELS, HatAvatar } from "@/components/clara/hat";
import { Icon } from "@/components/clara/icons";
import { Card, Dot, Label, PillButton } from "@/components/clara/ui";
import { type CallLine, callLines, messagesOfRun, toolParts } from "@/lib/activity";
import { duration, isOver, isWide, links, NODE, type NodeState, place, plannedRuns, type RunNode, runGraph, timeLeft } from "@/lib/run-graph";
import { signalRun } from "@/lib/use-work";
import type { RunView } from "@/lib/work-types";
import { cn } from "@/lib/utils";
import type { ComposerHandle, Mention } from "../composer";
import { agentName, type TaskSession, useTask } from "../session";
import { HAT_MENTIONS } from "../task-view";
import { Say, Thread } from "../thread";
import { Action, ChatColumn, Empty, WorkCard } from "./shell";

const TARGET_HATS: Record<string, HatId> = { researcher: "researcher", operator: "researcher", developer: "developer", "document-analyst": "document", specialist: "specialist" };

const START = /^\s*(start|go|go ahead|run it|yes|ok|okay|approve)[\s.!]*$/i;

/** One batch of agents drawn as a flow: before it starts, while it works and after. */
export function RunWork() {
  const task = useTask();
  const now = useClock(task.busy);
  const [picked, setPicked] = useState<string>();
  const [batch, setBatch] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const composer = useRef<ComposerHandle | null>(null);

  const ask = task.asks.find((a) => a.request.kind === "approval" && (a.call?.name === "delegate" || a.call?.name === "wide_run"));
  const planned = ask?.call ? plannedRuns(ask.call.callId, ask.call.input, (t) => TARGET_HATS[t] ?? "clara") : [];
  const batches = [...new Set(task.work.runs.map((r) => r.callId))];
  const callId = batch ?? batches.at(-1);
  const isPlan = planned.length > 0;
  const runs = isPlan ? planned : task.work.runs.filter((r) => r.callId === callId);
  const active = runs.filter((r) => r.status === "running");
  const live = !isPlan && (active.length > 0 || (task.busy && runs.some((r) => r.status === "waiting")));
  const control = controlOf(task, callId);
  const calls = new Map(runs.map((r) => [r.assignmentId, callLines(messagesOfRun(task.agents, r))]));
  const over = isOver(task.work, task.busy);

  const graph = runGraph(runs, {
    planned: isPlan,
    over,
    waitingForPerson: task.asks.some((a) => a !== ask),
    detail: (run) => describe(run, runs, calls.get(run.assignmentId) ?? [], isPlan, control.held.includes(run.assignmentId)),
  });
  const node = graph.nodes.find((n) => n.id === picked);
  const agent = node?.run && !isPlan ? node.run : undefined;

  const signal = async (body: Parameters<typeof signalRun>[2]) => {
    if (!task.id || !callId) return;
    setNotice((await signalRun(task.id, callId, body)) ?? undefined);
  };
  const answer = (allow: boolean) => {
    const options = ask?.request.options ?? [];
    const no = options.find((o) => o.style === "danger") ?? options.find((o) => /deny|no\b/i.test(o.id));
    const option = allow ? options.find((o) => o !== no) : no;
    return ask && option ? task.answer([{ interactionId: ask.interactionId, optionId: option.id }]) : Promise.resolve();
  };
  const say = async (text: string) => {
    if (!ask) return task.send(text);
    if (START.test(text)) return answer(true);
    // The plan as asked for is turned down, and Clara makes a new one from what was said.
    await answer(false);
    await task.send(text);
  };

  const label = isPlan ? "Plan ready" : live ? (control.paused ? "Paused" : "Running") : task.asks.length > 0 ? "Needs you" : task.busy ? "Checking" : "Finished";
  const mentions: Mention[] = active.length > 0 ? active.map((r) => ({ name: r.title, hint: agentName(r.hat), hat: r.hat })) : [...HAT_MENTIONS];
  const last = runs.reduce((max, r) => Math.max(max, r.finishedAt ? Date.parse(r.finishedAt) : 0), 0);
  const began = runs.reduce((min, r) => (r.startedAt ? Math.min(min, Date.parse(r.startedAt)) : min), Number.POSITIVE_INFINITY);
  const left = live ? timeLeft(runs, now) : undefined;
  const hats = new Set(runs.map((r) => r.hat)).size;
  const done = runs.filter((r) => r.status === "completed").length;
  const optional = isPlan ? runs.findLast((r) => runs.length > 1 && !runs.some((o) => o.dependsOn.includes(r.assignmentId))) : undefined;

  return (
    <>
      <ChatColumn
        handle={composer}
        mentions={mentions}
        onSend={say}
        placeholder={isPlan ? "Change the plan, or just say start" : "Steer Clara, or @ an agent"}
        standing={{ label, tone: isPlan || label === "Needs you" || label === "Paused" ? "honey" : "sage" }}
      >
        {agent ? (
          <AgentSide agent={agent} busy={task.busy} onNote={(text) => signal({ type: "note", assignmentId: agent.assignmentId, text })} />
        ) : (
          <Thread
            after={
              isPlan ? (
                <>
                  <Card className="flex flex-none flex-col gap-1.5 rounded-[20px] px-4 py-3">
                    <Label>Before I start</Label>
                    <span className="text-[13px] leading-[1.45]">
                      {reach(runs)} <b>Sending or publishing always asks.</b>
                    </span>
                  </Card>
                  {runs.length > 1 ? (
                    <div className="flex flex-none flex-wrap gap-2 pl-9.5">
                      <PillButton onClick={() => void say("Run them one by one instead.")}>Run them one by one instead</PillButton>
                      {optional ? <PillButton onClick={() => void say(`Skip ${optional.title}.`)}>Skip {optional.title.toLowerCase()}</PillButton> : null}
                    </div>
                  ) : null}
                </>
              ) : runs.length > 0 && live ? (
                <Happening calls={calls} now={now} runs={runs} />
              ) : null
            }
            size="narrow"
            skip={(a) => a === ask}
          />
        )}
      </ChatColumn>
      <WorkCard
        header={
          <>
            <span className="min-w-0 truncate pl-1 font-serif text-[19px]">{isPlan ? "Plan for this run" : task.title}</span>
            {runs.length > 0 ? (
              <span className={cn("ml-1.5 whitespace-nowrap rounded-full px-3.25 py-1.5 font-semibold text-[12.5px]", isPlan || control.paused ? "bg-honey text-honey-ink" : "bg-sage text-primary")}>
                <Dot className="mr-1" />
                {isPlan ? "Not started" : live ? (control.paused ? "Paused" : active.length === 0 ? (control.held.length > 0 ? "On hold" : "Starting") : active.length === 1 ? "1 working" : `${active.length} working together`) : `${done} of ${runs.length} finished`}
              </span>
            ) : null}
            <div className="ml-auto flex gap-2">
              {batches.length > 1 && !isPlan ? (
                <select aria-label="Run" className="rounded-full border border-line-pill bg-card px-3 text-[13px]" onChange={(e) => setBatch(e.target.value)} value={callId}>
                  {batches.map((b, i) => (
                    <option key={b} value={b}>
                      Run {i + 1}
                    </option>
                  ))}
                </select>
              ) : null}
              {isPlan ? (
                <>
                  <Action onClick={() => composer.current?.fill("Change the plan: ")}>Edit plan</Action>
                  <Action onClick={() => void answer(true)} primary>
                    Start the run
                  </Action>
                </>
              ) : live ? (
                <>
                  <Action onClick={() => void signal({ type: control.paused ? "resume" : "pause" })} title="Agents that are working finish their job; no new one starts">
                    {control.paused ? "Resume" : "Pause all"}
                  </Action>
                  <Action onClick={() => void signal({ type: "stop" })}>Stop run</Action>
                </>
              ) : null}
            </div>
          </>
        }
      >
        {runs.length === 0 ? (
          <Empty title="No agents yet">When a job is big enough to split, Clara shows who does what here, and you can steer each one.</Empty>
        ) : (
          <>
            {notice ? (
              <p aria-live="polite" className="flex-none bg-honey px-4 py-2 text-[13px] text-honey-ink">
                {notice}
              </p>
            ) : null}
            <div className="min-h-0 flex-1 overflow-auto">
              {isWide(runs) ? (
                <Grid nodes={graph.nodes} onPick={(n) => setPicked(n.id === picked ? undefined : n.id)} picked={picked} />
              ) : (
                <Flow graph={graph} onPick={(n) => setPicked(n.id === picked ? undefined : n.id)} picked={picked} />
              )}
            </div>
            <div className="flex flex-none flex-wrap items-center border-line-soft border-t px-3 pt-3.5 pb-4">
              {(isPlan
                ? [
                    ["Agents", `${hats} ${hats === 1 ? "hat" : "hats"}, ${runs.length} ${runs.length === 1 ? "job" : "jobs"}`],
                    ["Together at first", String(runs.filter((r) => r.wave === 0).length)],
                    ["Steps", String(graph.columns.length)],
                    ["Needs you", "to start"],
                  ]
                : [
                    ["Working now", `${active.length} ${active.length === 1 ? "agent" : "agents"}`],
                    ["Finished", `${done} of ${runs.length}`],
                    ["Elapsed", Number.isFinite(began) ? duration((live ? now : last || now) - began) : "Not started"],
                    ...(left !== undefined ? [["About", `${Math.max(1, Math.round(left / 60_000))} min left`]] : []),
                  ]
              ).map(([name, value]) => (
                <div className="flex flex-col gap-0.5 border-line-soft border-l px-4.5" key={name}>
                  <span className="text-[11.5px] text-muted-foreground">{name}</span>
                  <span className="font-serif text-[21px]">{value}</span>
                </div>
              ))}
            </div>
            {node ? (
              <Drawer
                calls={calls.get(node.id) ?? []}
                held={control.held.includes(node.id)}
                key={node.id}
                live={live}
                needing={graph.nodes.filter((n) => n.needs.includes(node.id)).map((n) => n.title)}
                node={node}
                onClose={() => setPicked(undefined)}
                onReassign={() => composer.current?.fill(`Give the ${node.title} job to another hat: `)}
                onSignal={signal}
              />
            ) : null}
          </>
        )}
      </WorkCard>
    </>
  );
}

/** What the running call last reported about itself. */
function controlOf(task: TaskSession, callId: string | undefined): { paused: boolean; held: readonly string[] } {
  const output = toolParts(task.messages).find((p) => p.callId === callId)?.output as { paused?: unknown; held?: unknown } | undefined;
  return { paused: output?.paused === true, held: Array.isArray(output?.held) ? output.held.filter((h): h is string => typeof h === "string") : [] };
}

/** The time now, each second while it matters. Zero until the page is live, so the server and browser agree. */
function useClock(running: boolean): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

const lower = (s: string) => s.replace(/^./, (c) => c.toLowerCase());

function describe(run: RunView, all: readonly RunView[], calls: readonly CallLine[], planned: boolean, held: boolean): { text: string; progress?: number } {
  const needs = run.dependsOn.flatMap((d) => all.find((r) => r.assignmentId === d && (planned || r.status !== "completed"))?.title ?? []);
  const last = calls.at(-1);
  switch (run.status) {
    case "running":
      return { text: last ? `${last.verb} ${last.target}`.trim() : "Getting started", progress: run.maxToolCalls > 0 ? Math.max(0.04, Math.min(1, calls.length / run.maxToolCalls)) : undefined };
    case "completed":
      return { text: run.summary?.replace(/\.$/, "") ?? "Finished" };
    case "waiting":
      return { text: held ? "On hold" : needs.length > 0 ? `Needs ${needs.map(lower).join(", ")}` : planned ? run.objective : "Ready to start" };
    case "blocked":
      return { text: "Blocked: something it needed failed" };
    case "stopped":
      return { text: "Stopped by you" };
    default:
      return { text: run.summary ?? "Didn't finish" };
  }
}

/** What the planned agents can reach, from what each kind of agent is allowed to do. */
function reach(runs: readonly RunView[]): string {
  const targets = new Set<string>(runs.map((r) => r.target));
  const reads = [targets.has("researcher") || targets.has("specialist") || targets.has("operator") ? "the public web" : "", targets.has("document-analyst") ? "your files" : "", targets.has("developer") ? "the repository" : ""].filter(Boolean);
  const writes = targets.has("developer") ? "Changes code only on a branch." : targets.has("document-analyst") ? "Writes new files only." : "";
  return `${reads.length > 0 ? `Reads ${reads.join(" and ")}.` : ""} ${writes}`.trim();
}

function Flow({ graph, picked, onPick }: { readonly graph: ReturnType<typeof runGraph>; readonly picked: string | undefined; readonly onPick: (node: RunNode) => void }) {
  const width = Math.max(720, NODE.left * 2 + graph.columns.length * NODE.dx);
  const height = NODE.top + graph.rows * NODE.dy + 16;
  return (
    <div className="relative mx-2 mt-1.5" style={{ width, height }}>
      {graph.columns.map((c, i) => (
        <div className="absolute top-3.5 w-42 leading-[normal]" key={c.title} style={{ left: NODE.left + i * NODE.dx }}>
          <div className="font-semibold text-[12px]">{c.title}</div>
          <div className="text-[11.5px] text-muted-foreground">{c.note}</div>
        </div>
      ))}
      <svg aria-hidden="true" className="absolute inset-0" height={height} width={width}>
        {links(graph.nodes).map((l) => (
          <path d={l.d} fill="none" key={l.key} stroke={l.active ? "#1F4D36" : "#CFC8B3"} strokeDasharray={l.active ? undefined : "5 5"} strokeWidth={l.active ? 2 : 1.6} />
        ))}
      </svg>
      {graph.nodes.map((n) => {
        const { x, y } = place(n);
        return (
          <button
            aria-pressed={n.id === picked}
            className={cn("absolute box-content flex flex-col gap-1.25 rounded-[18px] text-left", FRAMES[n.state], n.id === picked && "outline-3 outline-primary outline-offset-3")}
            key={n.id}
            onClick={() => onPick(n)}
            style={{ left: x, top: y, width: NODE.width, height: NODE.height, boxSizing: "border-box" }}
            type="button"
          >
            <span className="flex w-full items-center gap-2">
              <HatAvatar hat={n.hat} size={24} />
              <span className="min-w-0 flex-1 font-semibold text-[13px] leading-[1.2]">{n.title}</span>
              <Mark state={n.state} />
            </span>
            <span className="line-clamp-2 w-full break-words text-[11.5px] text-muted-foreground leading-[1.3]">{n.detail}</span>
            {n.state === "working" && n.progress !== undefined ? <Bar className="h-1.25" value={n.progress} /> : null}
          </button>
        );
      })}
    </div>
  );
}

/** A wide run: one small tile per item, so fifty agents fit on a screen. */
function Grid({ nodes, picked, onPick }: { readonly nodes: readonly RunNode[]; readonly picked: string | undefined; readonly onPick: (node: RunNode) => void }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5 p-4">
      {nodes
        .filter((n) => n.run)
        .map((n) => (
          <li key={n.id}>
            <button
              aria-pressed={n.id === picked}
              className={cn("flex h-19 w-full flex-col gap-1 rounded-[14px] text-left", FRAMES[n.state], n.id === picked && "outline-3 outline-primary outline-offset-2")}
              onClick={() => onPick(n)}
              type="button"
            >
              <span className="flex w-full items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-semibold text-[12.5px]">{n.title}</span>
                <Mark state={n.state} />
              </span>
              <span className="line-clamp-2 w-full break-words text-[11px] text-muted-foreground leading-[1.3]">{n.state === "planned" ? "" : n.detail}</span>
              {n.state === "working" && n.progress !== undefined ? <Bar className="mt-auto h-1" value={n.progress} /> : null}
            </button>
          </li>
        ))}
    </ul>
  );
}

const FRAMES: Record<NodeState, string> = {
  planned: "px-2.75 py-2.5",
  waiting: "px-2.75 py-2.5",
  working: "border-2 border-primary bg-card px-2.75 py-2.5 shadow-[0_0_0_4px_rgba(31,77,54,.12)]",
  done: "border border-[#CFE0D2] bg-card px-2.75 py-2.5",
  failed: "border border-[#E5BDB3] bg-card px-2.75 py-2.5",
};

function Mark({ state }: { readonly state: NodeState }) {
  const word = <span className="sr-only">{{ planned: "planned", waiting: "waiting", working: "working", done: "done", failed: "not finished" }[state]}</span>;
  if (state === "done") return <b className="text-[13px] text-primary">✓{word}</b>;
  if (state === "failed") return <b className="text-[13px] text-rose-ink">✕{word}</b>;
  if (state === "working") return <span className="size-2 flex-none rounded-full bg-primary">{word}</span>;
  return (
    <span className="flex flex-none text-fainter">
      <Dot hollow />
      {word}
    </span>
  );
}

function Bar({ value, className }: { readonly value: number; readonly className?: string }) {
  return (
    <span className={cn("block w-full flex-none overflow-hidden rounded-full bg-sage", className)}>
      <span className="block h-full bg-primary" style={{ width: `${Math.round(value * 100)}%` }} />
    </span>
  );
}

function Happening({ runs, calls, now }: { readonly runs: readonly RunView[]; readonly calls: ReadonlyMap<string, readonly CallLine[]>; readonly now: number }) {
  const rows = runs
    .filter((r) => r.startedAt)
    .map((r) => ({ run: r, at: r.finishedAt ? Date.parse(r.finishedAt) : Number.POSITIVE_INFINITY }))
    .sort((a, b) => b.at - a.at)
    .slice(0, 4);
  if (rows.length === 0) return null;
  return (
    <>
      <Card className="flex-none rounded-[20px] px-4 pt-2.5 pb-1">
        <Label className="block pb-1">Happening now</Label>
        {rows.map(({ run, at }) => (
          <div className="flex items-center gap-2.5 border-line-soft border-t py-2" key={run.id}>
            <HatAvatar hat={run.hat} size={26} />
            <span className="min-w-0 flex-1 text-[13px] leading-[1.35]">
              <b>{agentName(run.hat)}</b>
              <br />
              <span className="line-clamp-2 text-muted-foreground">{run.finishedAt ? `${run.status === "completed" ? "Finished" : "Couldn't finish"}: ${lower(run.title)}` : describe(run, runs, calls.get(run.assignmentId) ?? [], false, false).text}</span>
            </span>
            <span className="whitespace-nowrap text-[#8A7A52] text-[11.5px]">{at === Number.POSITIVE_INFINITY || now - at < 45_000 ? "now" : `${Math.max(1, Math.round((now - at) / 60_000))} min ago`}</span>
          </div>
        ))}
      </Card>
      <div className="flex-none pl-0.5 text-[12.5px] text-muted-foreground leading-[1.45]">Click any agent in the flow to see its work, or message it directly with @.</div>
    </>
  );
}

/** Beside the flow while one agent is picked: what it last said, and what can be asked of it. */
function AgentSide({ agent, busy, onNote }: { readonly agent: RunView; readonly busy: boolean; readonly onNote: (text: string) => Promise<void> }) {
  const task = useTask();
  const said = messagesOfRun(task.agents, agent)
    .findLast((m) => m.role === "assistant" && m.parts.some((p) => p.type === "text" && p.text.trim()))
    ?.parts.findLast((p) => p.type === "text" && p.text.trim());
  const running = agent.status === "running" && busy;
  return (
    <>
      <Say hat={agent.hat} size="narrow" text={said?.type === "text" ? said.text : (agent.summary ?? agent.objective)} />
      {running ? (
        <>
          <Card className="flex flex-none flex-col gap-1.5 rounded-[20px] px-4 py-3">
            <Label>You can</Label>
            <span className="text-[13px] leading-[1.5]">Message just this agent, ask it to wrap up without stopping the others, or give the job to another hat.</span>
          </Card>
          <div className="flex flex-none flex-wrap gap-2 pl-0.5">
            <PillButton onClick={() => void onNote("Name the sources behind each figure and claim.")}>Name the sources</PillButton>
            <PillButton onClick={() => void onNote("Keep the result short.")}>Keep it short</PillButton>
          </div>
        </>
      ) : null}
    </>
  );
}

function Drawer({
  node,
  calls,
  live,
  held,
  needing,
  onClose,
  onSignal,
  onReassign,
}: {
  readonly node: RunNode;
  readonly calls: readonly CallLine[];
  readonly live: boolean;
  readonly held: boolean;
  /** Jobs that can't start before this one. */
  readonly needing: readonly string[];
  readonly onClose: () => void;
  readonly onSignal: (signal: Parameters<typeof signalRun>[2]) => Promise<void>;
  readonly onReassign: () => void;
}) {
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  const { run, state } = node;
  const word = { planned: "not started", waiting: held ? "on hold" : "waiting", working: "running", done: "finished", failed: "not finished" }[state];
  let controls: ReactNode = null;
  if (run && live && state === "working") controls = <Action onClick={() => void onSignal({ type: "note", assignmentId: node.id, text: "Stop here: wrap up now and report what you have." })}>Wrap this one up</Action>;
  if (run && live && state === "waiting") controls = <Action onClick={() => void onSignal({ type: held ? "release" : "hold", assignmentId: node.id })}>{held ? "Let it start" : "Pause this one"}</Action>;
  return (
    <aside aria-label={node.title} className="absolute top-1.5 right-0 bottom-20 z-10 flex max-h-115 w-65.5 max-w-full flex-col gap-2.5 rounded-l-[20px] border-l bg-card p-4 shadow-[-10px_0_28px_rgba(60,50,20,.1)]">
      <div className="flex items-center gap-2.5">
        <HatAvatar hat={node.hat} size={34} />
        <span className="flex min-w-0 flex-1 flex-col leading-[1.25]">
          <b className="text-[14px]">{node.title}</b>
          <span className="text-[12px] text-muted-foreground">
            {node.hat === "clara" ? "Clara" : `${HAT_LABELS[node.hat]} hat`} · {word}
          </span>
        </span>
        <button aria-label="Close" className="text-[18px] text-muted-foreground" onClick={onClose} type="button">
          ×
        </button>
      </div>
      {node.progress !== undefined && state === "working" ? <Bar className="h-1.5" value={node.progress} /> : null}
      <div className="max-h-40 flex-none overflow-y-auto rounded-[14px] bg-panel px-3 py-2.5 text-[12.5px] leading-[1.45]">
        <b>Job</b>
        <br />
        {run?.objective ?? (node.id === "clara:check" ? "Clara reads each result against your request before she uses it." : "Clara asks you before anything is sent, published or pushed.")}
        {needing.length > 0 && state !== "done" ? (
          <>
            <br />
            <span className="text-muted-foreground">Waiting on this: {needing.join(", ")}</span>
          </>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {run && state !== "planned" ? (
          <>
            <Label>Its work so far</Label>
            {calls.length === 0 ? <p className="border-line-soft border-t py-1.75 text-[12.5px] text-muted-foreground">{run.summary ?? "Nothing yet"}</p> : null}
            {calls.slice(-12).map((c) => (
              <div className="flex gap-2 border-line-soft border-t py-1.75 text-[12.5px] leading-[1.4]" key={c.callId}>
                <span className="h-fit whitespace-nowrap rounded-[6px] bg-linen px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground lowercase">{c.verb}</span>
                <span className="min-w-0 break-words">
                  {c.target}
                  {c.note ? ` · ${c.note}` : ""}
                </span>
              </div>
            ))}
          </>
        ) : null}
      </div>
      {run && live ? (
        <div className="flex flex-wrap gap-2">
          {controls}
          <Action onClick={onReassign}>Reassign hat</Action>
        </div>
      ) : null}
      {run && live && state === "working" ? (
        <form
          className="flex flex-none items-center gap-2 rounded-[22px] border bg-card py-1.5 pr-1.5 pl-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!note.trim()) return;
            void onSignal({ type: "note", assignmentId: node.id, text: note.trim() }).then(() => setSent(true));
            setNote("");
          }}
        >
          <input
            aria-label={`Message the ${agentName(node.hat)}`}
            className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-faint"
            maxLength={4000}
            onChange={(e) => {
              setNote(e.target.value);
              setSent(false);
            }}
            placeholder={sent ? "Sent. Anything else?" : `Message the ${agentName(node.hat)}`}
            value={note}
          />
          <button aria-label="Send" className="flex size-8 flex-none items-center justify-center rounded-full bg-primary text-white" type="submit">
            <Icon name="send" size={15} />
          </button>
        </form>
      ) : null}
    </aside>
  );
}
