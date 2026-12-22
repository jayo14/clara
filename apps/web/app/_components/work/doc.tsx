"use client";

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { DocxInspection } from "@shared/artifacts/inspect";
import { MessageResponse } from "@/components/ai-elements/message";
import { HatAvatar, type HatName } from "@/components/clara/hat";
import { Icon } from "@/components/clara/icons";
import { Label, primaryClass } from "@/components/clara/ui";
import { commentMessage, parseComment } from "@/lib/activity";
import type { FileDetail } from "@/lib/work-types";
import { cn } from "@/lib/utils";
import { ChecksCard } from "../cards";
import { agentName, standing, useTask } from "../session";
import { Thread } from "../thread";
import { downloadUrl, useHat, useSurfaceFile } from "./file";
import { FilePicker } from "./file-picker";
import { Action, ActionLink, ChatColumn, Empty, SurfaceHeader, WorkCard } from "./shell";

interface Section {
  id: string;
  level: number;
  text: string;
}

export function DocWork() {
  const task = useTask();
  const hat = useHat("researcher", "researcher");
  const { files, id, detail, failed } = useSurfaceFile("doc");
  const pdf = detail && task.work.files.find((f) => f.format === "pdf" && stem(f.name) === stem(detail.file.name) && f.createdAt >= detail.file.createdAt);
  const ask = (format: string) => void task.send(`Export ${detail?.file.name} as a ${format} file.`);
  return (
    <>
      <ChatColumn placeholder="Ask Clara to change this document" standing={standing(task, { working: "Writing" })}>
        <Thread after={detail ? <ChecksCard checks={detail.checks} title="Before I call it done" /> : null} hat={hat} size="narrow" />
      </ChatColumn>
      <WorkCard
        header={
          <SurfaceHeader surface="doc">
            {detail ? (
              <>
                {detail.file.format === "docx" ? (
                  <ActionLink download={detail.file.name} href={downloadUrl(detail.file.id)}>
                    Export DOCX
                  </ActionLink>
                ) : (
                  <>
                    <ActionLink download={detail.file.name} href={downloadUrl(detail.file.id)}>
                      Download {detail.file.format.toUpperCase()}
                    </ActionLink>
                    <Action className="max-sm:hidden" disabled={task.busy} onClick={() => ask("DOCX")}>
                      Export DOCX
                    </Action>
                  </>
                )}
                {pdf ? (
                  <ActionLink download={pdf.name} href={downloadUrl(pdf.id)} primary>
                    Export PDF
                  </ActionLink>
                ) : (
                  <Action disabled={task.busy} onClick={() => ask("PDF")} primary>
                    Export PDF
                  </Action>
                )}
              </>
            ) : null}
          </SurfaceHeader>
        }
      >
        {detail ? <Reader detail={detail} key={detail.file.id} picker={<FilePicker detail={detail} files={files} />} /> : <Empty title={failed ? "This document didn't open" : id ? "Opening the document…" : "No document yet"}>{id ? (failed ? "Reload the page to try again." : "") : "Ask Clara for a report, memo or notes. You can read it here and comment on any section."}</Empty>}
      </WorkCard>
    </>
  );
}

const stem = (name: string) => name.replace(/\.[^.]+$/, "").toLowerCase();

function Reader({ detail, picker }: { readonly detail: FileDetail; readonly picker: ReactNode }) {
  const task = useTask();
  const { inspection, file } = detail;
  const markdown = useText(inspection.kind === "text" ? file.id : undefined);
  const doc = useMemo(() => (inspection.kind === "docx" ? fromDocx(inspection) : fromMarkdown(markdown ?? (inspection.kind === "text" ? inspection.excerpt : ""), file.format === "txt")), [inspection, markdown, file.format]);
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(doc.sections[0]?.id);
  const [commenting, setCommenting] = useState<string>();

  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const onScroll = () => {
      const top = box.getBoundingClientRect().top + 120;
      const end = box.scrollTop + box.clientHeight >= box.scrollHeight - 4 && box.scrollTop > 0;
      const passed = doc.sections.filter((s) => (box.querySelector(`#${s.id}`)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY) <= top);
      setActive((end ? doc.sections : passed).at(-1)?.id ?? doc.sections[0]?.id);
    };
    onScroll();
    box.addEventListener("scroll", onScroll, { passive: true });
    return () => box.removeEventListener("scroll", onScroll);
  }, [doc]);

  // The section the person just commented on, while Clara works on it.
  const last = task.messages.findLast((m) => m.role === "user")?.parts.find((p) => p.type === "text");
  const asked = task.busy && last?.type === "text" ? parseComment(last.text)?.on : undefined;
  const hats = [...new Set(task.work.runs.filter((r) => r.status === "completed" || r.status === "running").map((r) => r.hat))].slice(0, 4) as HatName[];
  const by: HatName[] = hats.length > 0 ? hats : ["clara"];
  const names = by.map(agentName);
  const least = Math.min(...doc.sections.map((s) => s.level), 9);

  return (
    <div className="flex min-h-0 flex-1 bg-background">
      <aside className="hidden w-42.5 flex-none overflow-y-auto pt-7 pr-3 pb-6 pl-5 md:block">
        <Label className="mb-2.5 block">On this page</Label>
        {doc.sections.length > 0 ? (
          <nav aria-label="On this page" className="border-l-2 pl-3">
            {doc.sections.map((s) => (
              <button className={cn("flex w-full items-center gap-2.5 py-1.5 text-left", s.level > least && "pl-3")} key={s.id} onClick={() => scroller.current?.querySelector(`#${s.id}`)?.scrollIntoView({ block: "start", behavior: "smooth" })} type="button">
                <span className={cn("h-0.5 flex-none rounded-[9px]", s.id === active ? "w-5 bg-primary" : "w-2.5 bg-[#C9C2AD]")} />
                <span className={cn("min-w-0 text-[12.5px]", s.id === active ? "font-semibold text-heading" : "text-muted-foreground")}>{s.text}</span>
              </button>
            ))}
          </nav>
        ) : (
          <p className="text-[12.5px] text-muted-foreground">No headings</p>
        )}
      </aside>
      <section className="min-w-0 flex-1 scroll-pt-5 overflow-y-auto p-4 md:pt-5.5 md:pr-5.5 md:pb-5.5 md:pl-1.5" ref={scroller}>
        <div className="mb-3 empty:hidden">{picker}</div>
        <article className="rounded-[22px] border bg-card px-5 py-6 shadow-[0_10px_36px_rgba(31,58,44,.07)] sm:px-9.5 sm:py-8.5">
          <span className="font-semibold text-[11px] text-primary uppercase tracking-[.08em]">
            {doc.kicker ?? (file.format === "docx" ? "Document" : "Notes")} · Version {file.version}
          </span>
          <h1 className="mt-2 mb-2.5 font-normal font-serif text-[30px] text-heading leading-[1.1] sm:text-[36px]">{doc.title ?? file.name.replace(/\.[^.]+$/, "")}</h1>
          <div className="mb-5.5 flex items-center gap-2 text-[12.5px] text-muted-foreground">
            {by.map((h) => (
              <HatAvatar hat={h} key={h} size={24} />
            ))}
            <span>
              {names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]}
              {doc.sources > 0 ? ` · ${doc.sources} ${doc.sources === 1 ? "source" : "sources"}` : ""}
            </span>
          </div>
          {doc.blocks.map((b, i) => {
            const heading = b.section;
            if (!heading) return <Block block={b} key={`${i}`} marked={asked !== undefined && asked === sectionOf(doc.blocks, i) && doc.blocks[i - 1]?.section !== undefined} />;
            const Tag = heading.level > least ? "h3" : "h2";
            return (
              <div className="group relative" id={heading.id} key={heading.id}>
                <Tag className={cn("mb-2", heading.level > least ? "font-semibold text-[15.5px]" : "font-medium font-serif text-[24px]")}>{heading.text}</Tag>
                <button
                  aria-label={`Comment on ${heading.text}`}
                  className="absolute top-0 right-0 rounded-full border border-line-pill bg-card p-1.5 text-ink-dim opacity-0 hover:border-primary focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
                  onClick={() => setCommenting(commenting === heading.id ? undefined : heading.id)}
                  type="button"
                >
                  <Icon name="chat" size={15} />
                </button>
                {commenting === heading.id ? <CommentBox on={heading.text} onClose={() => setCommenting(undefined)} /> : null}
              </div>
            );
          })}
          {inspection.kind === "docx" && inspection.paragraphs.length >= 200 ? <p className="text-[13px] text-muted-foreground">This is the start of a long document. Export it to read the rest.</p> : null}
        </article>
      </section>
    </div>
  );
}

export function CommentBox({ on, onClose, onSaved }: { readonly on: string; readonly onClose: () => void; /** Also keeps the comment somewhere, such as on the canvas. */ readonly onSaved?: (text: string) => Promise<string | null> }) {
  const task = useTask();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="mb-3 flex flex-col gap-2 rounded-[16px] border bg-panel-faint p-3 font-sans"
      onSubmit={async (e) => {
        e.preventDefault();
        const body = text.trim();
        if (!body) return;
        const failed = onSaved ? await onSaved(body) : null;
        if (failed) return setError(failed);
        onClose();
        await task.send(commentMessage(on, body));
      }}
    >
      <textarea aria-label={`Comment on ${on}`} autoFocus className="min-h-15 resize-none rounded-[10px] border bg-card px-3 py-2 text-[13.5px] outline-none focus:border-primary" maxLength={1000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Escape" && onClose()} placeholder="What should change here?" value={text} />
      {error ? <span className="text-[12.5px] text-rose-ink">{error}</span> : null}
      <span className="flex justify-end gap-2">
        <button className="rounded-full px-3 py-1.5 text-[13px] text-ink-dim" onClick={onClose} type="button">
          Cancel
        </button>
        <button className={cn(primaryClass, "px-3.5 py-1.5 text-[13px]")} disabled={!text.trim()} type="submit">
          Comment
        </button>
      </span>
    </form>
  );
}

interface DocBlock {
  section?: Section;
  text?: string;
  list?: boolean;
  table?: string[][];
  markdown?: string;
}
interface DocModel {
  title?: string;
  kicker?: string;
  sections: Section[];
  blocks: DocBlock[];
  sources: number;
}

const sectionOf = (blocks: readonly DocBlock[], at: number) => blocks.slice(0, at).findLast((b) => b.section)?.section?.text;

/** Numbered citations like [3], or else distinct links. */
function countSources(text: string): number {
  const cited = new Set([...text.matchAll(/\[(\d{1,3})\]/g)].map((m) => m[1]));
  return cited.size || new Set([...text.matchAll(/https?:\/\/[^\s)\]>"]+/g)].map((m) => m[0].replace(/[.,]$/, ""))).size;
}

function fromDocx(doc: DocxInspection): DocModel {
  const sections: Section[] = [];
  const blocks: DocBlock[] = [];
  const tables = [...(doc.tableData ?? [])];
  let title: string | undefined;
  const takeTables = (index: number) => {
    while (tables[0] && tables[0].after <= index) blocks.push({ table: tables.shift()?.rows });
  };
  takeTables(-1);
  doc.paragraphs.forEach((p, i) => {
    const level = /^title$/i.test(p.style ?? "") ? 0 : Number(p.style?.match(/^heading\s?(\d)$/i)?.[1] ?? Number.NaN);
    if (level === 0 || (title === undefined && i === 0 && level === 1)) title ??= p.text;
    else if (!Number.isNaN(level)) {
      const section = { id: `section-${i}`, level, text: p.text };
      sections.push(section);
      blocks.push({ section });
    } else blocks.push({ text: p.text, list: /list/i.test(p.style ?? "") });
    takeTables(i);
  });
  takeTables(Number.POSITIVE_INFINITY);
  return { title: title ?? doc.title, sections, blocks, sources: countSources(doc.paragraphs.map((p) => p.text).join("\n")) };
}

/** Splits Markdown at its headings, leaving code blocks whole. */
function fromMarkdown(source: string, plain: boolean): DocModel {
  if (plain) return { sections: [], blocks: [{ text: source }], sources: countSources(source) };
  const sections: Section[] = [];
  const blocks: DocBlock[] = [];
  let title: string | undefined;
  let run: string[] = [];
  let fenced = false;
  const flush = () => {
    if (run.join("").trim()) blocks.push({ markdown: run.join("\n") });
    run = [];
  };
  source.split("\n").forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const heading = fenced ? null : line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (!heading) return void run.push(line);
    flush();
    const text = (heading[2] as string).replace(/[*_`]/g, "");
    if (title === undefined && heading[1] === "#" && sections.length === 0) {
      title = text;
      return;
    }
    const section = { id: `section-${i}`, level: (heading[1] as string).length, text };
    sections.push(section);
    blocks.push({ section });
  });
  flush();
  return { title, sections, blocks, sources: countSources(source) };
}

/** The whole text file: the inspection only keeps its start. */
function useText(id: string | undefined): string | undefined {
  const [text, setText] = useState<string>();
  useEffect(() => {
    if (!id) return;
    let live = true;
    void fetch(downloadUrl(id, true))
      .then((r) => (r.ok ? r.text() : undefined))
      .then((t) => live && setText(t))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [id]);
  return text;
}

function Block({ block, marked }: { readonly block: DocBlock; readonly marked: boolean }) {
  if (block.table) return <Table rows={block.table} />;
  if (block.markdown) return <MessageResponse className={cn("clara-prose mb-4 text-[16.5px] leading-[1.65]", marked && "rounded-[10px] bg-sage px-2.5 py-0.5")}>{block.markdown}</MessageResponse>;
  return (
    <p className={cn("mb-4 whitespace-pre-wrap font-serif text-[16.5px] text-prose leading-[1.65]", block.list && "-mt-2 relative pl-5 before:absolute before:left-1 before:content-['•']", marked && "mb-3.5 rounded-[10px] bg-sage px-2.5 py-0.5")}>
      {(block.text ?? "").split(/(\[\d{1,3}\])/).map((bit, i) =>
        /^\[\d+\]$/.test(bit) ? (
          <sup className="static align-super text-[.83em] text-primary leading-[inherit]" key={`${i}`}>
            {bit}
          </sup>
        ) : (
          bit
        ),
      )}
      {marked ? <span className="animate-caret text-primary motion-reduce:animate-none">▍</span> : null}
    </p>
  );
}

function Table({ rows }: { readonly rows: readonly string[][] }) {
  const [head, ...body] = rows;
  if (!head) return null;
  return (
    <div className="mb-4 overflow-x-auto rounded-[14px] border">
      <table className="w-full border-separate border-spacing-0 text-[13.5px]">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th className={cn("border-b bg-linen px-3 py-2.25 text-left", i === 0 && "w-[34%]")} key={`${i}-${h}`} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, r) => (
            <tr key={`${r}-${row[0]}`}>
              {row.map((cell, c) => {
                const className = cn("px-3 py-2.25 text-left", r < body.length - 1 && "border-line-soft border-b");
                return c === 0 ? (
                  <th className={cn(className, "font-medium")} key={`${c}`} scope="row">
                    {cell}
                  </th>
                ) : (
                  <td className={className} key={`${c}`}>
                    {cell}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
