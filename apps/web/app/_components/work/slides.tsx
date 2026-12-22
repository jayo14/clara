"use client";

import { useEffect, useRef, useState } from "react";
import type { PptxSlide } from "@shared/artifacts/inspect";
import { Icon } from "@/components/clara/icons";
import { Label, PillButton } from "@/components/clara/ui";
import { cn } from "@/lib/utils";
import { ChecksCard } from "../cards";
import type { ComposerHandle } from "../composer";
import { standing, useTask } from "../session";
import { Thread } from "../thread";
import { downloadUrl, useHat, useSurfaceFile } from "./file";
import { FilePicker } from "./file-picker";
import { Action, ActionLink, ChatColumn, Empty, SurfaceHeader, WorkCard } from "./shell";

export function SlidesWork() {
  const task = useTask();
  const hat = useHat("document-analyst", "document");
  const { files, id, detail, failed } = useSurfaceFile("slides");
  const composer = useRef<ComposerHandle | null>(null);
  const [picked, setPicked] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const slides = detail?.inspection.kind === "pptx" ? detail.inspection.slides : [];
  const at = Math.min(picked, Math.max(0, slides.length - 1));
  const slide = slides[at];
  return (
    <>
      <ChatColumn handle={composer} placeholder="Ask Clara to change this deck" standing={standing(task, { working: "Rendering" })}>
        <Thread after={detail ? <ChecksCard checks={detail.checks} title="Checked before delivery" /> : null} hat={hat} size="narrow" />
      </ChatColumn>
      <WorkCard
        header={
          <SurfaceHeader surface="slides">
            {detail && slide ? (
              <>
                <Action onClick={() => setPresenting(true)}>Present</Action>
                <ActionLink download={detail.file.name} href={downloadUrl(detail.file.id)} primary>
                  Export PPTX
                </ActionLink>
              </>
            ) : null}
          </SurfaceHeader>
        }
      >
        {slide && detail ? (
          <div className="flex min-h-0 flex-1">
            <aside className="flex w-20 flex-none flex-col gap-2.5 overflow-y-auto border-line-soft border-r bg-panel-soft px-2 py-4 sm:w-32 sm:px-3">
              {slides.map((s, i) => (
                <button aria-current={i === at ? "true" : undefined} aria-label={`Slide ${s.index}${s.title ? `: ${s.title}` : ""}`} className="flex flex-none items-start gap-2 text-left" key={s.index} onClick={() => setPicked(i)} type="button">
                  <span className="w-3 flex-none pt-1.25 text-[11px] text-muted-foreground">{s.index}</span>
                  <span className={cn("flex aspect-video min-w-0 flex-1 flex-col justify-center gap-1 rounded-[8px] border p-1.75", i === at ? "border-2 border-primary bg-hat-clara" : "bg-card hover:border-primary")}>
                    <span className="h-1.25 w-[70%] rounded-[9px] bg-[rgba(31,58,44,.55)]" />
                    <span className="h-0.75 w-[90%] rounded-[9px] bg-[rgba(31,58,44,.2)]" />
                    <span className="h-0.75 w-[55%] rounded-[9px] bg-[rgba(31,58,44,.2)]" />
                  </span>
                </button>
              ))}
              <PillButton className="mt-1 flex-none justify-center px-2.5 py-1.5" onClick={() => composer.current?.fill(`Add a slide after slide ${slide.index} about `)}>
                <Icon name="plus" size={14} />
                New
              </PillButton>
            </aside>
            <section className="flex min-w-0 flex-1 flex-col gap-4.5 overflow-y-auto p-4 sm:p-6">
              <FilePicker detail={detail} files={files} />
              <SlideFace slide={slide} />
              {slide.notes ? (
                <div className="flex flex-none flex-col gap-1.5 rounded-[18px] border border-line-soft bg-panel-faint px-4.5 py-3.5">
                  <Label>Speaker notes</Label>
                  <span className="whitespace-pre-wrap text-[13.5px] text-ink-soft leading-[1.55]">{slide.notes}</span>
                </div>
              ) : null}
              {slide.images > 0 ? <p className="flex-none text-[12px] text-muted-foreground">{slide.images === 1 ? "A picture on this slide shows" : `${slide.images} pictures on this slide show`} in the exported PPTX.</p> : null}
            </section>
          </div>
        ) : (
          <Empty title={failed ? "This deck didn't open" : id ? "Opening the deck…" : "No deck yet"}>{id ? (failed ? "Reload the page to try again." : "") : "Ask Clara for a presentation. Its slides, notes and checks show here."}</Empty>
        )}
      </WorkCard>
      {presenting && slides.length > 0 ? <Present at={at} onClose={() => setPresenting(false)} onMove={setPicked} slides={slides} /> : null}
    </>
  );
}

/** The slide's own words and chart, set in Clara's type. The PPTX keeps its own styling. */
function SlideFace({ slide, big = false }: { readonly slide: PptxSlide; readonly big?: boolean }) {
  const [first, ...others] = slide.text;
  // A short line in capitals above the title is a kicker, not a paragraph.
  const kicker = first && first.length <= 40 && first === first.toUpperCase() && /[A-Z]/.test(first) ? first : undefined;
  const body = kicker ? others : slide.text;
  return (
    <div className="@container w-full flex-none">
      <div className={cn("flex aspect-video w-full overflow-hidden bg-card", !big && "box-content rounded-[20px] border shadow-[0_14px_40px_rgba(31,58,44,.1)]")} style={{ fontSize: "calc(100cqw / 558)" }}>
        <div className="flex min-w-0 flex-[1_1_54%] box-content flex-col justify-center gap-[12em] overflow-hidden p-[34em]">
          {kicker ? <span className="font-semibold text-[11em] text-primary tracking-[.08em]">{kicker}</span> : null}
          <span className="font-serif text-heading leading-[1.1]"><span className="block text-[32em]">{slide.title ?? `Slide ${slide.index}`}</span></span>
          {body.slice(0, 8).map((t, i) => {
            const small = /^(source|note)s?:/i.test(t);
            return (
              <span className={cn("block", small ? "text-muted-foreground leading-normal" : "text-ink-mid leading-[1.55]")} key={`${i}-${t}`}>
                <span className={cn("block", small ? "text-[12em]" : body.length > 4 ? "text-[11.5em]" : "text-[13.5em]")}>{t}</span>
              </span>
            );
          })}
        </div>
        {slide.chart && slide.chart.values.length > 0 ? <SlideChart chart={slide.chart} /> : null}
      </div>
    </div>
  );
}

function SlideChart({ chart }: { readonly chart: NonNullable<PptxSlide["chart"]> }) {
  const values = chart.values.slice(0, 8);
  const top = Math.max(...values.map(Math.abs), 1);
  const step = 272 / values.length;
  const bar = Math.min(42, step * 0.62);
  return (
    <div className="flex min-w-0 flex-[1_1_46%] box-content flex-col justify-center gap-[8em] bg-[#E7EEDF] p-[24em]">
      {chart.title ? <span className="font-semibold text-primary"><span className="text-[12em]">{chart.title}</span></span> : null}
      <svg aria-label={`${chart.title ?? "Chart"}: ${values.map((v, i) => `${chart.labels[i] ?? i + 1} ${v}`).join(", ")}`} role="img" viewBox="0 0 290 200" width="100%">
        {values.map((v, i) => {
          const h = Math.max(2, (Math.abs(v) / top) * 140);
          const x = 3 + step * i + (step - bar) / 2;
          return (
            <g key={`${chart.labels[i]}-${i}`}>
              <title>{`${chart.labels[i] ?? i + 1}: ${v}`}</title>
              <rect fill={i === values.length - 1 ? "#1F4D36" : "#B9CDBB"} height={h} rx={11} width={bar} x={x} y={170 - h} />
              <text fill="#5C5A4D" fontSize="13" textAnchor="middle" x={x + bar / 2} y={188}>
                {(chart.labels[i] ?? "").slice(0, 10)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Present({ slides, at, onMove, onClose }: { readonly slides: readonly PptxSlide[]; readonly at: number; readonly onMove: (at: number) => void; readonly onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
    // Full screen is a nicety: some browsers refuse it, and the overlay still covers the page.
    void box.current?.requestFullscreen?.().catch(() => undefined);
    const onChange = () => {
      if (!document.fullscreenElement) onClose();
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
    // biome-ignore lint/correctness/useExhaustiveDependencies: opens once
  }, []);
  const move = (by: number) => onMove(Math.max(0, Math.min(slides.length - 1, at + by)));
  return (
    <div
      aria-label="Presentation"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#14261C] outline-none"
      onKeyDown={(e) => {
        if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key)) move(1);
        else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) move(-1);
        else if (e.key === "Escape") onClose();
        else return;
        e.preventDefault();
      }}
      ref={box}
      role="dialog"
      tabIndex={-1}
    >
      <button aria-label="Next slide" className="w-[min(100vw,177.78vh)] cursor-default text-left" onClick={() => move(1)} tabIndex={-1} type="button">
        <SlideFace big slide={slides[at] as PptxSlide} />
      </button>
      <div className="absolute right-4 bottom-4 flex items-center gap-2 text-[13px] text-white/80">
        {at + 1} / {slides.length}
        <button aria-label="Stop presenting" className="rounded-full bg-white/15 p-2 text-white hover:bg-white/25" onClick={onClose} type="button">
          <Icon name="close" size={16} />
        </button>
      </div>
    </div>
  );
}
