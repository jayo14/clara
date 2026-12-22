"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { PillButton, pillClass } from "@/components/clara/ui";
import { type Shared, shareLink } from "@/lib/use-work";
import { cn } from "@/lib/utils";
import { ChecksCard } from "../cards";
import { standing, useTask } from "../session";
import { Thread } from "../thread";
import { downloadUrl, useHat, useSurfaceFile } from "./file";
import { FilePicker } from "./file-picker";
import { Action, ActionLink, ChatColumn, Empty, ShareNotice, SurfaceHeader, WorkCard } from "./shell";

export function PdfWork() {
  const task = useTask();
  const hat = useHat("document-analyst", "document");
  const { files, id, detail, failed } = useSurfaceFile("pdf");
  const [shared, setShared] = useState<Shared>();
  return (
    <>
      <ChatColumn placeholder="Ask Clara to change this PDF" standing={standing(task, { working: "Rendering", finished: "Rendered" })}>
        <Thread
          after={
            detail ? (
              <>
                <ChecksCard checks={detail.checks} title="Rendered, then checked" />
                <button className="self-start pl-9.5 text-left text-[12.5px] text-muted-foreground underline hover:text-foreground disabled:opacity-60" disabled={task.busy} onClick={() => void task.send(`Ask the Software engineer to rebuild the layout of ${detail.file.name}.`)} type="button">
                  Ask the Software engineer to rebuild the layout
                </button>
              </>
            ) : null
          }
          hat={hat}
          size="narrow"
        />
      </ChatColumn>
      <WorkCard
        header={
          <SurfaceHeader surface="pdf">
            {detail ? (
              <>
                <Action onClick={async () => setShared(await shareLink("artifact", detail.file.id))}>Share</Action>
                <ActionLink download={detail.file.name} href={downloadUrl(detail.file.id)} primary>
                  Download PDF
                </ActionLink>
              </>
            ) : null}
          </SurfaceHeader>
        }
      >
        {shared ? (
          <p aria-live="polite" className="flex flex-none items-center gap-3 border-line-soft border-b bg-sage px-4 py-2 text-[13px] text-primary">
            <ShareNotice onChange={setShared} shared={shared} />
          </p>
        ) : null}
        {detail ? (
          <Viewer id={detail.file.id} key={detail.file.id} picker={<FilePicker detail={detail} files={files} />} />
        ) : (
          <Empty title={failed ? "This PDF didn't open" : id ? "Opening the PDF…" : "No PDF yet"}>{id ? (failed ? "Reload the page to try again." : "") : "Ask Clara for a PDF, or to turn one of her documents into one."}</Empty>
        )}
      </WorkCard>
    </>
  );
}

/** A page's width at 100%, as the design sets it. */
const PAGE = 440;
const THUMBS = 60;

function Viewer({ id, picker }: { readonly id: string; readonly picker: ReactNode }) {
  const [doc, setDoc] = useState<PDFDocumentProxy>();
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [query, setQuery] = useState<string>();
  const [found, setFound] = useState<string>();
  const texts = useRef<string[] | undefined>(undefined);

  useEffect(() => {
    let live = true;
    let close = () => {};
    void (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      const task = pdfjs.getDocument({ url: downloadUrl(id, true), enableXfa: false });
      close = () => void task.destroy();
      const loaded = await task.promise;
      if (live) setDoc(loaded);
    })().catch(() => live && setFailed(true));
    return () => {
      live = false;
      close();
    };
  }, [id]);

  const search = async () => {
    const words = query?.trim().toLowerCase();
    if (!doc || !words) return;
    setFound("Searching…");
    texts.current ??= await Promise.all(
      Array.from({ length: doc.numPages }, async (_, i) => {
        const { items } = await (await doc.getPage(i + 1)).getTextContent();
        return items
          .map((t) => ("str" in t ? t.str + (t.hasEOL ? " " : "") : ""))
          .join("")
          .replace(/\s+/g, " ")
          .toLowerCase();
      }),
    );
    const hits = texts.current.flatMap((t, i) => (t.includes(words) ? [i + 1] : []));
    if (hits.length === 0) return setFound("Not found");
    // Searching again moves to the next page that has it.
    const next = hits.find((p) => p > page) ?? (hits[0] as number);
    setPage(next);
    setFound(`Page ${next}, ${hits.indexOf(next) + 1} of ${hits.length}`);
  };

  if (failed) return <Empty title="This PDF can't be shown here">Download it to open it on your device.</Empty>;
  if (!doc) return <Empty title="Opening the PDF…">{""}</Empty>;
  const go = (to: number) => setPage(Math.max(1, Math.min(doc.numPages, to)));
  return (
    <div className="flex min-h-0 flex-1">
      <aside className="hidden w-28 flex-none flex-col gap-3 overflow-y-auto border-line-soft border-r bg-panel-soft p-4 sm:flex">
        {Array.from({ length: Math.min(doc.numPages, THUMBS) }, (_, i) => i + 1).map((n) => (
          <button aria-current={n === page ? "true" : undefined} aria-label={`Page ${n}`} className="flex flex-none flex-col items-center gap-1.25" key={n} onClick={() => go(n)} type="button">
            <span className={cn("block w-full overflow-hidden rounded-[6px] border bg-white", n === page ? "border-2 border-primary" : "hover:border-primary")}>
              <Page doc={doc} n={n} width={80} />
            </span>
            <span className="text-[11px] text-muted-foreground">{n}</span>
          </button>
        ))}
      </aside>
      <section className="flex min-w-0 flex-1 flex-col items-center overflow-auto bg-[#ECE8DA]">
        <div className="sticky top-0 left-0 z-10 flex w-full flex-none flex-wrap items-center justify-center gap-2.5 p-3">
          <span className={cn(pillClass, "gap-2 tabular-nums")}>
            <button aria-label="Previous page" className="text-faint hover:text-primary disabled:opacity-40" disabled={page === 1} onClick={() => go(page - 1)} type="button">
              ‹
            </button>
            {page} / {doc.numPages}
            <button aria-label="Next page" className="text-faint hover:text-primary disabled:opacity-40" disabled={page === doc.numPages} onClick={() => go(page + 1)} type="button">
              ›
            </button>
          </span>
          <span className={cn(pillClass, "tabular-nums")}>
            <button aria-label="Zoom out" className="hover:text-primary" onClick={() => setZoom(Math.max(50, zoom - 25))} type="button">
              −
            </button>
            {zoom}%
            <button aria-label="Zoom in" className="hover:text-primary" onClick={() => setZoom(Math.min(300, zoom + 25))} type="button">
              +
            </button>
          </span>
          {query === undefined ? (
            <PillButton onClick={() => setQuery("")}>Search</PillButton>
          ) : (
            <form
              className={pillClass}
              onSubmit={(e) => {
                e.preventDefault();
                void search();
              }}
            >
              <input
                aria-label="Search this PDF"
                autoFocus
                className="w-32 bg-transparent outline-none"
                onChange={(e) => {
                  setQuery(e.target.value);
                  setFound(undefined);
                }}
                onKeyDown={(e) => e.key === "Escape" && setQuery(undefined)}
                placeholder="Search"
                value={query}
              />
              <span aria-live="polite" className="text-[12px] text-muted-foreground">
                {found}
              </span>
            </form>
          )}
          {picker}
        </div>
        <div className="mx-auto mt-1 mb-6 flex-none overflow-hidden rounded-[6px] bg-white shadow-[0_14px_40px_rgba(31,58,44,.15)]" style={{ width: `min(${(PAGE * zoom) / 100}px, ${Math.max(92, zoom * 0.92)}%)` }}>
          <Page doc={doc} n={page} width={(PAGE * zoom) / 100} />
        </div>
      </section>
    </div>
  );
}

/** One page drawn to a canvas, once it is near the screen. */
function Page({ doc, n, width }: { readonly doc: PDFDocumentProxy; readonly n: number; readonly width: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const watch = useCallback((el: HTMLSpanElement | null) => {
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setNear(true), { rootMargin: "300px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!near) return;
    let task: { cancel: () => void } | undefined;
    let live = true;
    void (async () => {
      const page = await doc.getPage(n);
      const target = canvas.current;
      if (!live || !target) return;
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: (width / base.width) * Math.min(2, window.devicePixelRatio || 1) });
      target.width = Math.floor(viewport.width);
      target.height = Math.floor(viewport.height);
      const render = page.render({ canvas: target, viewport });
      task = render;
      await render.promise;
    })().catch(() => undefined);
    return () => {
      live = false;
      task?.cancel();
    };
  }, [doc, n, width, near]);
  return (
    <span className="block" ref={watch}>
      <canvas aria-label={`Page ${n}`} className="block h-auto min-h-10 w-full" ref={canvas} role="img" />
    </span>
  );
}
