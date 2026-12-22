"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import type { View } from "@/lib/work-types";
import { CodeWork } from "./work/code";
import { ComputerWork } from "./work/computer";
import { DesignWork } from "./work/design";
import { DocWork } from "./work/doc";
import { RunWork } from "./work/run";
import { SheetWork } from "./work/sheet";
import { SlidesWork } from "./work/slides";

// The PDF reader is large, and most tasks never open it.
const PdfWork = dynamic(() => import("./work/pdf").then((m) => m.PdfWork), { ssr: false });

/** The chat beside one kind of work. Below a laptop's width the two take turns. */
export function WorkView({ view }: { readonly view: Exclude<View, "task"> }) {
  const [chat, setChat] = useState(false);
  return (
    <div className="group/work flex h-[calc(100dvh-56px)] flex-col overflow-hidden lg:h-dvh lg:flex-row" data-chat={chat || undefined}>
      <div className="flex flex-none gap-1.5 border-b px-4 py-2 lg:hidden">
        {[true, false].map((side) => (
          <button aria-pressed={chat === side} className={chat === side ? "rounded-full bg-primary px-3.5 py-1.5 font-semibold text-[13px] text-white" : "rounded-full px-3.5 py-1.5 text-[13px] text-ink-dim"} key={String(side)} onClick={() => setChat(side)} type="button">
            {side ? "Chat" : "Work"}
          </button>
        ))}
      </div>
      {view === "code" ? <CodeWork /> : null}
      {view === "design" ? <DesignWork /> : null}
      {view === "slides" ? <SlidesWork /> : null}
      {view === "doc" ? <DocWork /> : null}
      {view === "sheet" ? <SheetWork /> : null}
      {view === "pdf" ? <PdfWork /> : null}
      {view === "computer" ? <ComputerWork /> : null}
      {view === "run" ? <RunWork /> : null}
    </div>
  );
}
