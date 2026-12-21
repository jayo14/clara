"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import type { PersonAction } from "@shared/computer";
import { Card, Dot, Label } from "@/components/clara/ui";
import { useComputer } from "@/lib/use-work";
import type { ComputerFrame } from "@/lib/work-types";
import { cn } from "@/lib/utils";
import { ApprovalCard, Note } from "../cards";
import type { ComposerHandle } from "../composer";
import { PlanStep } from "../panel";
import { type Standing, useTask } from "../session";
import { Thread } from "../thread";
import { Action, ChatColumn, Empty, WorkCard } from "./shell";

const KEYS = new Set(["Enter", "Tab", "Escape", "Backspace", "Delete", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"]);
const REPLAY_FRAMES = 120;

/** Clara's browser: watch it, pause her, or take the mouse. */
export function ComputerWork() {
  const task = useTask();
  const { computer, loaded, signal } = useComputer(task.id, task.busy || task.open);
  const [notice, setNotice] = useState<string>();
  const composer = useRef<ComposerHandle | null>(null);
  const replay = useReplay(computer?.frame ?? null);

  const ask = task.asks.find((a) => a.request.kind === "approval" && a.call?.name === "computer");
  const open = computer?.status === "active" && (task.busy || task.open);
  const mine = open && computer.driver === "user";
  const paused = open && computer.driver === "paused";
  const yours = Boolean(ask) || mine || paused;
  const send = async (body: Parameters<typeof signal>[0]) => {
    const error = await signal(body);
    setNotice(error ?? undefined);
    return error;
  };

  const standing: Standing = ask ? { label: "Needs you", tone: "honey" } : mine || paused ? { label: "Paused", tone: "honey" } : open ? { label: "Working", tone: "sage" } : { label: "Finished", tone: "sage" };
  const steps = computer?.steps ?? [];
  const at = steps.filter((s) => s.state !== "pending").length;

  return (
    <>
      <ChatColumn handle={composer} placeholder={ask ? "Ask Clara to change something first" : mine || paused ? "Tell Clara where to pick up" : "Tell Clara what to do next"} standing={standing}>
        <Thread
          after={
            <>
              {ask ? (
                <ApprovalCard
                  ask={ask}
                  extra={(approve) => (
                    <button
                      className="rounded-full border border-line-pill bg-card px-3.75 py-2 font-semibold text-[13px] hover:border-primary"
                      onClick={() =>
                        // Once the person drives, the waiting step only looks at the page, so letting it go on is safe.
                        void send({ type: "take" }).then((error) => (error ? undefined : approve()))
                      }
                      type="button"
                    >
                      Take over
                    </button>
                  )}
                  size="narrow"
                />
              ) : null}
              {mine ? (
                <Card className="flex flex-none flex-col gap-1.5 rounded-[20px] border-honey-line bg-honey px-4 py-3">
                  <b className="text-[13px]">You are in control</b>
                  <span className="text-[#5C4A1E] text-[13px] leading-[1.45]">{computer.waitingFor ? `${computer.waitingFor.replace(/\.$/, "")}. ` : ""}Clara can see the screen but won't click or type until you hand back.</span>
                </Card>
              ) : null}
              {steps.length > 0 ? (
                <Card className="flex-none rounded-[20px] px-4 py-2.5">
                  <Label className="block pb-1">What Clara is doing</Label>
                  <ol>
                    {steps.slice(-12).map((s, i) => (
                      <PlanStep key={`${i}-${s.label}`} label={s.label} state={s.state} />
                    ))}
                  </ol>
                </Card>
              ) : null}
              {open && !yours ? <Note>Clara stops and hands over for sign-ins, payments and anything she can't undo.</Note> : null}
            </>
          }
          hat="researcher"
          size="narrow"
          skip={(a) => a === ask}
        />
      </ChatColumn>
      <WorkCard
        header={
          <>
            <span className="pl-1 font-serif text-[19px]">Clara's computer</span>
            {computer ? (
              <span className={cn("ml-1.5 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3.25 py-1.5 font-semibold text-[12.5px]", yours ? "bg-honey text-honey-ink" : open ? "bg-sage text-primary" : "bg-linen text-ink-dim")}>
                <Dot />
                {ask ? "Waiting for you" : mine ? "You are driving" : paused ? "Paused" : open ? "Clara is driving" : "Closed"}
              </span>
            ) : null}
            <div className="ml-auto flex gap-2">
              {open ? (
                mine ? (
                  <>
                    <Action onClick={task.stop}>Stop task</Action>
                    <Action onClick={() => void send({ type: "resume" })} primary>
                      Hand back to Clara
                    </Action>
                  </>
                ) : (
                  <>
                    <Action onClick={() => void send({ type: paused ? "resume" : "pause" })}>{paused ? "Resume" : "Pause"}</Action>
                    <Action onClick={() => void send({ type: "take" })} primary>
                      Take control
                    </Action>
                  </>
                )
              ) : null}
            </div>
          </>
        }
      >
        {computer ? (
          <>
            <Address driving={mine} key={computer.url} onAct={(action) => void send({ type: "act", action })} url={computer.url} />
            <div aria-live="polite" className="flex flex-none flex-wrap items-center gap-2.5 px-3.5 pb-2.5 text-[13px] text-ink-mid">
              <span className={cn("font-semibold", yours ? "text-honey-ink" : "text-primary")}>{ask ? "Paused before a final click" : mine ? "Your turn" : paused ? "Paused" : open ? "Watching live" : "Finished"}</span>
              <span>
                {notice ??
                  (ask
                    ? "Clara never submits, pays or deletes without you."
                    : mine
                      ? "Click and type as normal. Clara is paused and watching."
                      : paused
                        ? "Clara stops before her next step. Resume, or take control."
                        : open
                          ? "Clara is using the page. Anything final waits for you."
                          : "This is the last thing Clara had on screen.")}
              </span>
            </div>
            <Screen computer={computer} driving={mine} frame={replay.frame ?? computer.frame} honey={yours} onAct={(action) => void send({ type: "act", action })} replaying={replay.frame !== null} />
            <div className="flex flex-none items-center gap-3 border-line-soft border-t px-4.5 py-3">
              <span className="whitespace-nowrap text-[12px] text-muted-foreground">{steps.length > 0 ? `Step ${at} of ${steps.length}` : "No steps yet"}</span>
              <div className="flex flex-1 gap-1">
                {steps.map((s, i) => (
                  <span className={cn("h-2 flex-1 rounded-full", s.state === "pending" ? "bg-line-pill" : "bg-primary")} key={`${i}-${s.label}`} />
                ))}
              </div>
              {open && !mine && !paused ? (
                <span className="whitespace-nowrap rounded-full bg-sage px-2.75 py-1 font-semibold text-[12px] text-primary"><Dot className="mr-1" />Live</span>
              ) : (
                <button className="whitespace-nowrap rounded-full bg-linen px-2.75 py-1 font-semibold text-[12px] text-ink-dim disabled:opacity-60" disabled={!replay.ready} onClick={replay.toggle} title={replay.ready ? undefined : "Replays what this window has seen, once there is something to play"} type="button">
                  {replay.frame !== null ? "Stop replay" : "Replay"}
                </button>
              )}
            </div>
          </>
        ) : (
          <Empty title={loaded ? "Clara's computer is off" : "Connecting…"}>{loaded ? "When a task needs a website, Clara opens it here. You can watch, pause her or take over at any time." : ""}</Empty>
        )}
      </WorkCard>
    </>
  );
}

function Address({ url, driving, onAct }: { readonly url: string; readonly driving: boolean; readonly onAct: (action: PersonAction) => void }) {
  const [text, setText] = useState(url.replace(/^https:\/\//, ""));
  const secure = url.startsWith("https://");
  return (
    <form
      className="flex flex-none items-center gap-2.5 px-3.5 pt-3 pb-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        const to = text.trim();
        if (to) onAct({ type: "open", url: /^https?:\/\//i.test(to) ? to : `https://${to}` });
      }}
    >
      <span className="text-[16px] text-faint tracking-[6px]">
        <button aria-label="Back" className="enabled:hover:text-primary" disabled={!driving} onClick={() => onAct({ type: "back" })} type="button">
          ‹
        </button>{" "}
        <span aria-hidden="true">›</span>
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-1 rounded-full bg-panel px-4 py-2 text-[13px] text-ink-mid">
        {secure ? <span className="text-faint">🔒</span> : null}
        {driving ? <input aria-label="Address" className="min-w-0 flex-1 bg-transparent outline-none" onChange={(e) => setText(e.target.value)} value={text} /> : <span className="truncate">{url.replace(/^https?:\/\//, "") || "New page"}</span>}
      </span>
    </form>
  );
}

function Screen({ computer, frame, driving, honey, replaying, onAct }: { readonly computer: ComputerFrame; readonly frame: string | null; readonly driving: boolean; readonly honey: boolean; readonly replaying: boolean; readonly onAct: (action: PersonAction) => void }) {
  const [mouse, setMouse] = useState<{ x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", timer: undefined as ReturnType<typeof setTimeout> | undefined });
  const scrolled = useRef({ dy: 0, timer: undefined as ReturnType<typeof setTimeout> | undefined });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `typed` is a ref that never changes
  useEffect(() => () => clearTimeout(typed.current.timer), []);

  const flush = () => {
    clearTimeout(typed.current.timer);
    const { text } = typed.current;
    typed.current.text = "";
    if (text) onAct({ type: "type", text });
  };
  // Letters are sent together, a moment after the last one, so the page keeps up.
  const write = (text: string) => {
    typed.current.text += text;
    clearTimeout(typed.current.timer);
    typed.current.timer = setTimeout(flush, 250);
  };
  const onKey = (e: KeyboardEvent) => {
    if (!driving || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key.length === 1) write(e.key);
    else if (KEYS.has(e.key)) {
      flush();
      onAct({ type: "key", key: e.key as Extract<PersonAction, { type: "key" }>["key"] });
    } else return;
    e.preventDefault();
  };
  const pointer = driving ? mouse : computer.pointer;
  return (
    <div className={cn("relative mx-3.5 mb-3 min-h-0 flex-1 overflow-hidden rounded-[18px] border-3 bg-white", honey ? "border-honey-dot shadow-[0_0_0_5px_rgba(184,121,26,.16)]" : "border-primary shadow-[0_0_0_5px_rgba(31,77,54,.14)]")}>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: takes the person's clicks and keys while they drive */}
      <div
        aria-label={driving ? "Clara's screen. Click and type here." : "Clara's screen"}
        className={cn("size-full overflow-auto outline-none", driving && "cursor-none")}
        onKeyDown={onKey}
        onPaste={(e) => {
          if (!driving) return;
          e.preventDefault();
          flush();
          const text = e.clipboardData.getData("text").slice(0, 2000);
          if (text) onAct({ type: "type", text });
        }}
        onWheel={(e) => {
          if (!driving) return;
          scrolled.current.dy += e.deltaY;
          clearTimeout(scrolled.current.timer);
          scrolled.current.timer = setTimeout(() => {
            const dy = Math.max(-5000, Math.min(5000, Math.round(scrolled.current.dy)));
            scrolled.current.dy = 0;
            if (dy) onAct({ type: "scroll", dy });
          }, 150);
        }}
        ref={box}
        role={driving ? "application" : "img"}
        tabIndex={driving ? 0 : undefined}
      >
        <div
          className="relative w-full"
          onPointerDown={(e) => {
            if (!driving) return;
            flush();
            const r = e.currentTarget.getBoundingClientRect();
            onAct({ type: "click", x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
          }}
          onPointerLeave={() => setMouse(null)}
          onPointerMove={(e) => {
            if (!driving) return;
            const r = e.currentTarget.getBoundingClientRect();
            setMouse({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
          }}
        >
          {/* biome-ignore lint/performance/noImgElement: a live frame, never cached or resized by the server */}
          {frame ? <img alt={computer.title || "The page Clara has open"} className="block w-full" draggable={false} src={`data:image/jpeg;base64,${frame}`} /> : <p className="p-8 text-center text-[13px] text-muted-foreground">Waiting for the page…</p>}
          {pointer && frame && !replaying ? (
            <span className="pointer-events-none absolute z-5 transition-[left,top] duration-200" style={{ left: `${pointer.x * 100}%`, top: `${pointer.y * 100}%`, transitionDuration: driving ? "0ms" : undefined }}>
              <svg aria-hidden="true" className="block" height="22" viewBox="0 0 24 24" width="22">
                <path d="M5 3l14 7-6 2-2 6z" fill={driving ? "#B8791A" : "#1F4D36"} stroke="#fff" strokeWidth="1.5" />
              </svg>
              <span className={cn("absolute top-5 left-4 whitespace-nowrap rounded-full px-2.5 py-0.75 font-semibold text-[12px] text-white", driving ? "bg-honey-dot" : "bg-primary")}>{driving ? "You" : "Clara"}</span>
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Plays back the screens this window has seen. Nothing more is stored than what was already shown. */
function useReplay(frame: string | null): { frame: string | null; ready: boolean; toggle: () => void } {
  const seen = useRef<string[]>([]);
  const [at, setAt] = useState<number>();
  if (frame && at === undefined && seen.current.at(-1) !== frame) seen.current = [...seen.current, frame].slice(-REPLAY_FRAMES);
  useEffect(() => {
    if (at === undefined) return;
    const timer = setTimeout(() => setAt(at + 1 < seen.current.length ? at + 1 : undefined), 700);
    return () => clearTimeout(timer);
  }, [at]);
  return { frame: at === undefined ? null : (seen.current[at] ?? null), ready: seen.current.length > 1, toggle: () => setAt(at === undefined ? 0 : undefined) };
}
