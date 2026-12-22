"use client";

import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import type { CanvasEdit, DesignItem, DesignItemData } from "@shared/design";
import { HatAvatar } from "@/components/clara/hat";
import { Icon, type IconName } from "@/components/clara/icons";
import { Card, Label, primaryClass } from "@/components/clara/ui";
import { toolParts } from "@/lib/activity";
import { frameDocument, frameFiles } from "@/lib/frame";
import { type Shared, shareLink, useCanvas } from "@/lib/use-work";
import { cn } from "@/lib/utils";
import { standing, useTask } from "../session";
import { Thread } from "../thread";
import { CommentBox } from "./doc";
import { Action, ChatColumn, ShareNotice, SurfaceHeader, WorkCard } from "./shell";

type Frame = Extract<DesignItemData, { kind: "frame" }> & { id: string };
type Comment = Extract<DesignItemData, { kind: "comment" }> & { id: string };
type Pinned = Extract<DesignItemData, { kind: "note" }> & { id: string };
type Tool = "select" | "hand" | "frame" | "text" | "comment";

const TOOLS: readonly { id: Tool; label: string; icon: IconName; key: string }[] = [
  { id: "select", label: "Select", icon: "cursor", key: "v" },
  { id: "hand", label: "Hand", icon: "hand", key: "h" },
  { id: "frame", label: "Frame", icon: "frame", key: "f" },
  { id: "text", label: "Text", icon: "text", key: "t" },
  { id: "comment", label: "Comment", icon: "chat", key: "c" },
];

/** At 100% a 1440-pixel screen is this wide, so a whole flow fits on the canvas. */
const BASE = 236 / 1440;
/** Where the first frame sits, clear of the frame list. */
const HOME = { x: 184, y: 80 };

type Gesture =
  | { kind: "pan"; from: { x: number; y: number }; pan: { x: number; y: number } }
  | { kind: "move"; id: string; from: { x: number; y: number }; at: { x: number; y: number }; moved: boolean }
  | { kind: "resize"; frame: Frame; left: boolean; top: boolean; from: { x: number; y: number } }
  | { kind: "draw"; from: { x: number; y: number }; to: { x: number; y: number } };

export function DesignWork() {
  const task = useTask();
  const { canvas, edit, loaded, preview } = useCanvas(task.id, task.busy);
  const [tool, setTool] = useState<Tool>("select");
  const [zoom, setZoom] = useState(100);
  const [pan, setPan] = useState(HOME);
  const [selected, setSelected] = useState<string>();
  const [gesture, setGesture] = useState<Gesture>();
  const [writing, setWriting] = useState<{ kind: "note" | "comment"; x: number; y: number; frame?: Frame }>();
  const [pin, setPin] = useState<string>();
  const [asking, setAsking] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [shared, setShared] = useState<Shared>();
  const board = useRef<HTMLDivElement>(null);
  const placed = useRef(false);

  const items = canvas.items.map((i) => ({ id: i.id, ...i.data }));
  const frames = items.filter((i): i is Frame => i.kind === "frame");
  const notes = items.filter((i): i is Pinned => i.kind === "note");
  const comments = items.filter((i): i is Comment => i.kind === "comment");
  const pins = comments.filter((c) => !c.replyTo);
  const scale = (BASE * zoom) / 100;
  const drawing = task.busy ? drawingNow(task.messages, frames) : undefined;

  // Opens on the frames, wherever Clara put them.
  useEffect(() => {
    if (placed.current || !loaded || frames.length === 0) return;
    placed.current = true;
    setPan({ x: HOME.x - Math.min(...frames.map((f) => f.x)) * scale, y: HOME.y - Math.min(...frames.map((f) => f.y)) * scale });
    setSelected(frames[0]?.id);
  });

  const point = (e: { clientX: number; clientY: number }) => {
    const box = board.current?.getBoundingClientRect();
    return { x: (e.clientX - (box?.left ?? 0) - pan.x) / scale, y: (e.clientY - (box?.top ?? 0) - pan.y) / scale };
  };
  const save = async (change: CanvasEdit) => {
    const error = await edit(change);
    setNotice(error ?? undefined);
    setShared(undefined);
    return error;
  };
  const patch = (id: string, change: { x?: number; y?: number; width?: number; height?: number }) =>
    preview((c) => ({ ...c, items: c.items.map((i): DesignItem => (i.id === id ? { ...i, data: { ...i.data, ...change } as DesignItemData } : i)) }));

  const start = (e: PointerEvent, frame?: Frame) => {
    if (e.button !== 0) return;
    setPin(undefined);
    setNotice(undefined);
    const at = point(e);
    if (tool === "text") return setWriting({ kind: "note", ...at });
    if (tool === "comment") return setWriting({ kind: "comment", x: frame ? at.x - frame.x : at.x, y: frame ? at.y - frame.y : at.y, frame });
    board.current?.setPointerCapture(e.pointerId);
    if (tool === "frame") return setGesture({ kind: "draw", from: at, to: at });
    setSelected(frame?.id);
    if (tool === "select" && frame) setGesture({ kind: "move", id: frame.id, from: at, at: { x: frame.x, y: frame.y }, moved: false });
    else setGesture({ kind: "pan", from: { x: e.clientX, y: e.clientY }, pan });
  };
  const drag = (e: PointerEvent) => {
    if (!gesture) return;
    const at = point(e);
    if (gesture.kind === "pan") setPan({ x: gesture.pan.x + e.clientX - gesture.from.x, y: gesture.pan.y + e.clientY - gesture.from.y });
    else if (gesture.kind === "draw") setGesture({ ...gesture, to: at });
    else if (gesture.kind === "move") {
      const moved = gesture.moved || Math.hypot(at.x - gesture.from.x, at.y - gesture.from.y) * scale > 4;
      if (!moved) return;
      setGesture({ ...gesture, moved });
      patch(gesture.id, { x: Math.round(gesture.at.x + at.x - gesture.from.x), y: Math.round(gesture.at.y + at.y - gesture.from.y) });
    } else patch(gesture.frame.id, resized(gesture, at));
  };
  const drop = (e: PointerEvent) => {
    if (!gesture) return;
    setGesture(undefined);
    const at = point(e);
    if (gesture.kind === "move" && gesture.moved) void save({ type: "move", id: gesture.id, x: Math.round(gesture.at.x + at.x - gesture.from.x), y: Math.round(gesture.at.y + at.y - gesture.from.y) });
    else if (gesture.kind === "resize") void save({ type: "resize", id: gesture.frame.id, ...resized(gesture, at) });
    else if (gesture.kind === "draw") {
      setTool("select");
      const big = Math.abs(at.x - gesture.from.x) > 80 && Math.abs(at.y - gesture.from.y) > 80;
      // A click places a standard screen; a drag draws one to size.
      const box = big ? { x: Math.min(at.x, gesture.from.x), y: Math.min(at.y, gesture.from.y), width: Math.min(4000, Math.abs(at.x - gesture.from.x)), height: Math.min(4000, Math.abs(at.y - gesture.from.y)) } : { x: at.x, y: at.y, width: 1440, height: 936 };
      void save({ type: "frame", name: `Frame ${frames.length + 1}`, x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) });
    }
  };
  const zoomTo = (next: number, around?: { x: number; y: number }) => {
    const to = Math.round(Math.max(25, Math.min(600, next)));
    const box = board.current;
    const mid = around ?? { x: (box?.clientWidth ?? 0) / 2, y: (box?.clientHeight ?? 0) / 2 };
    setPan((p) => ({ x: mid.x - ((mid.x - p.x) * to) / zoom, y: mid.y - ((mid.y - p.y) * to) / zoom }));
    setZoom(to);
  };
  // React listens to wheel passively, and a pinch must not zoom the whole page.
  const wheel = useRef<(e: WheelEvent) => void>(() => undefined);
  wheel.current = (e) => {
    if ((e.target as Element).closest("[data-scrolls]")) return;
    e.preventDefault();
    const box = board.current?.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) zoomTo(zoom * Math.exp(-e.deltaY / 300), { x: e.clientX - (box?.left ?? 0), y: e.clientY - (box?.top ?? 0) });
    else setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
  };
  useEffect(() => {
    const el = board.current;
    if (!el) return;
    const on = (e: WheelEvent) => wheel.current(e);
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  }, []);

  const goTo = (frame: Frame) => {
    setSelected(frame.id);
    setPan({ x: HOME.x - frame.x * scale, y: HOME.y - frame.y * scale });
  };
  const onKey = (e: KeyboardEvent) => {
    if ((e.target as Element).closest("textarea,input")) return;
    const frame = frames.find((f) => f.id === selected);
    const nudge = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
    const picked = TOOLS.find((t) => t.key === e.key && !e.metaKey && !e.ctrlKey);
    if (nudge && frame) {
      const to = { x: frame.x + (nudge[0] as number), y: frame.y + (nudge[1] as number) };
      patch(frame.id, to);
      void save({ type: "move", id: frame.id, ...to });
    } else if ((e.key === "Delete" || e.key === "Backspace") && frame) setAsking(frame.id);
    else if (e.key === "Escape") {
      setTool("select");
      setWriting(undefined);
      setPin(undefined);
      setAsking(undefined);
    } else if (picked) setTool(picked.id);
    else return;
    e.preventDefault();
  };
  const exportFrames = async () => {
    const drawn = frames.filter((f) => f.html);
    const { strToU8, zipSync } = await import("fflate");
    const names = frameFiles(drawn.map((f) => f.name));
    const zip = zipSync(Object.fromEntries(drawn.map((f, i) => [names[i] as string, strToU8(f.html)])));
    const url = URL.createObjectURL(new Blob([zip as Uint8Array<ArrayBuffer>], { type: "application/zip" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${task.title.replace(/[^\w -]+/g, "").trim() || "design"}.zip`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const removing = frames.find((f) => f.id === asking);
  const ghost = gesture?.kind === "draw" ? gesture : undefined;
  return (
    <>
      <ChatColumn placeholder="Ask Clara, or @ a hat" standing={standing(task, { working: "Designing" })}>
        <Thread
          after={
            frames.some((f) => f.html) && !task.busy ? (
              <button className="self-center text-[12.5px] text-muted-foreground underline hover:text-foreground" onClick={() => void task.send("The design is signed off. Hand it to the Software engineer to build.")} type="button">
                Design signed off? Hand to Software engineer
              </button>
            ) : null
          }
          hat="designer"
          size="narrow"
        />
      </ChatColumn>
      <WorkCard
        header={
          <SurfaceHeader surface="design">
            {frames.length > 0 && task.id ? (
              <>
                <Action
                  onClick={async () => {
                    setNotice(undefined);
                    setShared(await shareLink("design", task.id as string));
                  }}
                >
                  Share
                </Action>
                <Action disabled={!frames.some((f) => f.html)} onClick={() => void exportFrames().catch(() => setNotice("The export didn't work. Try again."))} primary>
                  Export
                </Action>
              </>
            ) : null}
          </SurfaceHeader>
        }
      >
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the canvas takes keys for its tools */}
        <section
          aria-label="Design canvas"
          className={cn("relative flex-1 touch-none select-none overflow-hidden bg-[#EFEBDD] outline-none", tool === "hand" ? (gesture ? "cursor-grabbing" : "cursor-grab") : tool === "select" ? "" : "cursor-crosshair")}
          onKeyDown={onKey}
          onPointerCancel={() => setGesture(undefined)}
          onPointerDown={(e) => start(e)}
          onPointerMove={drag}
          onPointerUp={drop}
          ref={board}
          style={{ backgroundImage: "radial-gradient(#D2CBB5 1.3px, transparent 1.3px)", backgroundSize: "24px 24px", backgroundPosition: `${pan.x - HOME.x}px ${pan.y - HOME.y}px` }}
          tabIndex={0}
        >
          {frames.map((f) => {
            const on = f.id === selected;
            const moving = gesture?.kind === "move" && gesture.moved && gesture.id === f.id;
            return (
              <div className={cn("absolute", moving && "z-10 rotate-2")} key={f.id} style={{ left: pan.x + f.x * scale, top: pan.y + f.y * scale, width: f.width * scale, height: f.height * scale }}>
                <span className="absolute bottom-full left-0 mb-2 max-w-full truncate font-semibold text-[12px] text-muted-foreground">
                  {f.name}
                  {moving ? " (dragging)" : ""}
                </span>
                {moving ? (
                  <div className="size-full rounded-[14px] border-2 border-primary border-dashed bg-[rgba(220,230,216,.55)]" onPointerDown={(e) => e.stopPropagation()} />
                ) : (
                  <div
                    className={cn("absolute inset-0 overflow-hidden rounded-[14px] border border-[#D9D2BD] bg-background shadow-[0_6px_20px_rgba(31,58,44,.08)]", on && "outline-2 outline-primary", tool === "select" && "cursor-move")}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      board.current?.focus({ preventScroll: true });
                      start(e, f);
                    }}
                  >
                    {f.html ? (
                      <iframe className="pointer-events-none origin-top-left border-0" loading="lazy" sandbox="" srcDoc={frameDocument(f.html)} style={{ width: f.width, height: f.height, transform: `scale(${scale})` }} tabIndex={-1} title={f.name} />
                    ) : (
                      <span className="flex size-full items-center justify-center p-2 text-center text-[12px] text-muted-foreground">Ask Clara to draw this</span>
                    )}
                  </div>
                )}
                {on && !moving ? (
                  <>
                    {[
                      [true, true],
                      [false, true],
                      [true, false],
                      [false, false],
                    ].map(([left, top]) => (
                      <span
                        className={cn("absolute box-content size-2.5 rounded-[3px] border-2 border-primary bg-white", left ? "-left-1.5" : "-right-1.5", top ? "-top-1.5" : "-bottom-1.5", left === top ? "cursor-nwse-resize" : "cursor-nesw-resize")}
                        key={`${left}${top}`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          board.current?.setPointerCapture(e.pointerId);
                          setGesture({ kind: "resize", frame: f, left: Boolean(left), top: Boolean(top), from: point(e) });
                        }}
                      />
                    ))}
                    <span className="absolute -bottom-8 left-0 whitespace-nowrap rounded-[8px] bg-primary px-2.25 py-0.75 font-semibold text-[11px] text-white">
                      {Math.round(f.width)} × {Math.round(f.height)}
                    </span>
                  </>
                ) : null}
                {drawing?.id === f.id ? <Presence label={`Designer · drawing ${f.name}`} /> : null}
              </div>
            );
          })}
          {notes.map((n) => (
            <NoteCard key={n.id} left={pan.x + n.x * scale} onRemove={() => void save({ type: "remove", id: n.id })} text={n.text} top={pan.y + n.y * scale} />
          ))}
          {pins.map((c, i) => {
            const on = frames.find((f) => f.id === c.frameId);
            const left = pan.x + ((on?.x ?? 0) + c.x) * scale;
            const top = pan.y + ((on?.y ?? 0) + c.y) * scale;
            return (
              <div className="absolute z-10" key={c.id} onPointerDown={(e) => e.stopPropagation()} style={{ left, top }}>
                <button
                  aria-expanded={pin === c.id}
                  aria-label={`Comment ${i + 1}`}
                  className="absolute bottom-0 left-0 box-content flex size-7 items-center justify-center rounded-[50%_50%_50%_4px] border-2 border-white bg-primary font-bold text-[12px] text-white shadow-[0_2px_8px_rgba(0,0,0,.2)]"
                  onClick={() => setPin(pin === c.id ? undefined : c.id)}
                  type="button"
                >
                  {i + 1}
                </button>
                {pin === c.id ? (
                  <Popover>
                    {[c, ...comments.filter((r) => r.replyTo === c.id)].map((m) => (
                      <p className="flex gap-2.5 text-[13px] leading-[1.45]" key={m.id}>
                        {m.author === "clara" ? <HatAvatar hat="designer" size={26} /> : <span className="flex size-7 flex-none items-center justify-center rounded-full bg-primary font-semibold text-[10.5px] text-background">{task.person.initials}</span>}
                        <span className="min-w-0 whitespace-pre-wrap">{m.text}</span>
                      </p>
                    ))}
                    <button className="self-end text-[12.5px] text-muted-foreground underline" onClick={() => void save({ type: "remove", id: c.id }).then(() => setPin(undefined))} type="button">
                      Resolve
                    </button>
                  </Popover>
                ) : null}
              </div>
            );
          })}
          {ghost ? (
            <div
              className="pointer-events-none absolute rounded-[14px] border-2 border-primary border-dashed bg-[rgba(220,230,216,.55)]"
              style={{ left: pan.x + Math.min(ghost.from.x, ghost.to.x) * scale, top: pan.y + Math.min(ghost.from.y, ghost.to.y) * scale, width: Math.abs(ghost.to.x - ghost.from.x) * scale, height: Math.abs(ghost.to.y - ghost.from.y) * scale }}
            />
          ) : null}
          {writing ? (
            <div className="absolute z-20" onPointerDown={(e) => e.stopPropagation()} style={{ left: pan.x + ((writing.frame?.x ?? 0) + writing.x) * scale, top: pan.y + ((writing.frame?.y ?? 0) + writing.y) * scale }}>
              {writing.kind === "note" ? (
                <NoteForm
                  onClose={() => {
                    setWriting(undefined);
                    setTool("select");
                  }}
                  onSave={(text) => save({ type: "note", x: Math.round(writing.x), y: Math.round(writing.y), text })}
                />
              ) : (
                <div className="w-72">
                  <CommentBox
                    on={writing.frame?.name ?? "the canvas"}
                    onClose={() => {
                      setWriting(undefined);
                      setTool("select");
                    }}
                    onSaved={(text) => save({ type: "comment", frameId: writing.frame?.id ?? null, x: Math.round(writing.x), y: Math.round(writing.y), text, replyTo: null })}
                  />
                </div>
              )}
            </div>
          ) : null}
          {loaded && items.length === 0 && !writing ? (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 p-8 text-center">
              <span className="font-serif text-[24px]">A blank canvas</span>
              <span className="max-w-90 text-[14px] text-muted-foreground leading-[1.5]">Ask Clara to design a screen, or draw a frame and tell her what goes in it.</span>
            </div>
          ) : null}
          {frames.length > 0 ? (
            <Card className="absolute top-3 left-3 flex max-h-[60%] w-43 flex-col gap-0.5 overflow-y-auto rounded-[18px] p-2.5 max-sm:hidden" data-scrolls onPointerDown={(e) => e.stopPropagation()}>
              <Label className="px-2.5 pt-0.5 pb-1.5">Frames</Label>
              {frames.map((f) => (
                <button aria-pressed={f.id === selected} className={cn("flex-none truncate rounded-[10px] px-2.5 py-1.75 text-left text-[12.5px]", f.id === selected ? "bg-accent-strong font-semibold" : "text-ink-mid hover:bg-linen")} key={f.id} onClick={() => goTo(f)} type="button">
                  {f.name}
                </button>
              ))}
            </Card>
          ) : null}
          <div className="pointer-events-none absolute inset-x-0 bottom-4.5 flex flex-col items-center gap-2">
            {removing || notice || shared ? (
              <div aria-live="polite" className="pointer-events-auto flex max-w-[90%] items-center gap-3 rounded-full border bg-card px-4 py-2 text-[13px]" onPointerDown={(e) => e.stopPropagation()}>
                {removing ? (
                  <>
                    Remove {removing.name} and its comments?
                    <button
                      className="font-semibold text-rose-ink"
                      onClick={() => {
                        setAsking(undefined);
                        setSelected(undefined);
                        void save({ type: "remove", id: removing.id });
                      }}
                      type="button"
                    >
                      Remove
                    </button>
                    <button onClick={() => setAsking(undefined)} type="button">
                      Keep
                    </button>
                  </>
                ) : notice || !shared ? (
                  <span className="break-all">{notice}</span>
                ) : (
                  <ShareNotice onChange={setShared} shared={shared} />
                )}
              </div>
            ) : null}
            <Card className="pointer-events-auto flex items-center gap-0.5 rounded-[22px] p-1.25" onPointerDown={(e) => e.stopPropagation()} role="toolbar">
              {TOOLS.map((t) => (
                <button
                  aria-label={t.label}
                  aria-pressed={t.id === tool}
                  className={cn("flex size-9.5 items-center justify-center rounded-[13px]", t.id === tool ? "bg-primary text-white" : "text-ink-soft hover:bg-linen")}
                  key={t.id}
                  onClick={() => {
                    setTool(t.id);
                    setWriting(undefined);
                  }}
                  title={`${t.label} (${t.key.toUpperCase()})`}
                  type="button"
                >
                  <Icon name={t.icon} size={19} />
                </button>
              ))}
              <span className="mx-1.5 h-6 w-px bg-border" />
              <button
                className="min-w-14 px-2 text-center text-[13px] text-ink-mid tabular-nums hover:text-primary"
                onClick={() => zoomTo(zoom >= 200 ? 50 : zoom < 100 ? 100 : zoom < 150 ? 150 : 200)}
                title="Change zoom. Pinch or Ctrl and scroll for more."
                type="button"
              >
                {zoom}%
              </button>
            </Card>
          </div>
        </section>
      </WorkCard>
    </>
  );
}

const clamp = (n: number) => Math.round(Math.max(120, Math.min(4000, n)));

function resized({ frame, left, top, from }: Extract<Gesture, { kind: "resize" }>, at: { x: number; y: number }) {
  const width = clamp(frame.width + (left ? from.x - at.x : at.x - from.x));
  const height = clamp(frame.height + (top ? from.y - at.y : at.y - from.y));
  return { x: Math.round(left ? frame.x + frame.width - width : frame.x), y: Math.round(top ? frame.y + frame.height - height : frame.y), width, height };
}

/** The frame Clara is drawing right now, when it is one that is already on the canvas. */
function drawingNow(messages: Parameters<typeof toolParts>[0], frames: readonly Frame[]): Frame | undefined {
  const last = toolParts(messages).at(-1);
  if (last?.name !== "canvas") return undefined;
  const input = (last.input ?? {}) as { action?: string; id?: string; name?: string };
  return input.action === "draw" ? frames.findLast((f) => f.id === input.id || f.name === input.name) : undefined;
}

function Presence({ label }: { readonly label: string }) {
  return (
    <span className="pointer-events-none absolute bottom-2 left-[62%] z-10 flex items-start whitespace-nowrap">
      <svg aria-hidden="true" height="20" viewBox="0 0 24 24" width="20">
        <path d="M5 3l14 7-6 2-2 6z" fill="#C4533A" stroke="#fff" strokeWidth="1.5" />
      </svg>
      <span className="mt-1 ml-1.5 rounded-full bg-clay px-2.5 py-1 font-semibold text-[12px] text-white">{label}</span>
    </span>
  );
}

function Popover({ children }: { readonly children: ReactNode }) {
  return <div className="absolute top-2 left-0 flex w-68 flex-col gap-2.5 rounded-[18px] border bg-card p-3.5 shadow-[0_8px_30px_rgba(31,77,54,.12)]">{children}</div>;
}

const noteClass = "absolute box-content w-30.5 rounded-[6px] bg-[#F7E3A6] p-3.5 text-[#3B2A08] text-[13px] leading-[1.45] shadow-[0_8px_18px_rgba(0,0,0,.12)]";

function NoteCard({ text, left, top, onRemove }: { readonly text: string; readonly left: number; readonly top: number; readonly onRemove: () => void }) {
  const [first = "", ...rest] = text.split("\n");
  return (
    <div className={cn(noteClass, "group -rotate-2")} style={{ left, top }}>
      {rest.length > 0 ? <b className="block">{first}</b> : first}
      {rest.length > 0 ? <span className="whitespace-pre-wrap">{rest.join("\n")}</span> : null}
      <button aria-label="Remove note" className="absolute top-1 right-1 rounded-full p-1 opacity-0 focus-visible:opacity-100 group-hover:opacity-100" onClick={onRemove} onPointerDown={(e) => e.stopPropagation()} type="button">
        <Icon name="close" size={12} />
      </button>
    </div>
  );
}

function NoteForm({ onSave, onClose }: { readonly onSave: (text: string) => Promise<string | null>; readonly onClose: () => void }) {
  const [text, setText] = useState("");
  return (
    <form
      className={noteClass}
      onSubmit={async (e) => {
        e.preventDefault();
        if (text.trim() && (await onSave(text.trim()))) return;
        onClose();
      }}
    >
      <textarea aria-label="Note" autoFocus className="min-h-16 w-full resize-none bg-transparent outline-none" maxLength={500} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Escape" && onClose()} placeholder="Write a note" value={text} />
      <button className={cn(primaryClass, "px-3 py-1 text-[12px]")} type="submit">
        Pin
      </button>
    </form>
  );
}
