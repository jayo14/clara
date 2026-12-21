import type { Inspection, XlsxSheet } from "../../../../shared/artifacts/inspect";
import { MarkdownPreview } from "./markdown-preview";

/*
 * Previews built from Clara's own inspection of the file, not from the agent's description.
 * PDFs use the browser's viewer through the owner-only download route.
 */
export function ArtifactPreview({ id, inspection }: { readonly id: string; readonly inspection: Inspection }) {
  switch (inspection.kind) {
    case "pdf":
      return (
        <iframe
          className="h-[80vh] w-full rounded-lg border bg-white"
          src={`/api/artifacts/${encodeURIComponent(id)}/download?inline=1`}
          title="PDF preview"
        />
      );
    case "docx":
      return (
        <article className="mx-auto max-w-2xl space-y-3 rounded-lg border bg-white px-10 py-12 text-neutral-900 shadow-sm">
          {inspection.paragraphs.map((p, i) => {
            const level = headingLevel(p.style);
            const key = `${i}-${p.text.slice(0, 12)}`;
            if (level === 0) return <h1 className="font-semibold text-3xl" key={key}>{p.text}</h1>;
            if (level === 1) return <h2 className="pt-3 font-semibold text-2xl" key={key}>{p.text}</h2>;
            if (level && level >= 2) return <h3 className="pt-2 font-semibold text-lg" key={key}>{p.text}</h3>;
            if (/list/i.test(p.style ?? "")) return <p className="pl-5 before:-ml-4 before:mr-2 before:content-['•']" key={key}>{p.text}</p>;
            return <p className="leading-relaxed" key={key}>{p.text}</p>;
          })}
          {inspection.paragraphs.length === 0 ? <p className="text-neutral-500">This document has no text.</p> : null}
          {inspection.images || inspection.tables ? (
            <p className="border-t pt-3 text-neutral-500 text-xs">
              Also contains {inspection.tables} table(s) and {inspection.images} image(s); download the file to see them.
            </p>
          ) : null}
        </article>
      );
    case "xlsx":
      return (
        <div className="space-y-6">
          {inspection.sheets.map((s) => (
            <SheetPreview key={s.name} sheet={s} />
          ))}
        </div>
      );
    case "pptx":
      return (
        <ol className="grid gap-4 sm:grid-cols-2">
          {inspection.slides.map((s) => (
            <li className="flex aspect-video flex-col gap-2 overflow-hidden rounded-lg border bg-white p-5 text-neutral-900 shadow-sm" key={s.index}>
              <span className="text-neutral-400 text-xs">Slide {s.index}</span>
              {s.title ? <h3 className="font-semibold text-lg leading-tight">{s.title}</h3> : null}
              <ul className="space-y-1 text-sm">
                {s.text.slice(0, 8).map((t, i) => (
                  <li className="line-clamp-2" key={`${s.index}-${i}`}>
                    {t}
                  </li>
                ))}
              </ul>
              {s.images ? <span className="mt-auto text-neutral-400 text-xs">{s.images} image(s)</span> : null}
            </li>
          ))}
        </ol>
      );
    case "text":
      if (inspection.table) return <Grid rows={inspection.table} />;
      if (inspection.format === "md") return <MarkdownPreview text={inspection.excerpt} />;
      return <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border bg-muted/40 p-4 text-sm">{inspection.excerpt}</pre>;
  }
}

function headingLevel(style: string | undefined): number | undefined {
  if (!style) return undefined;
  if (/^title$/i.test(style)) return 0;
  const m = style.match(/^heading\s?(\d)$/i);
  return m ? Number(m[1]) : undefined;
}

function SheetPreview({ sheet }: { readonly sheet: XlsxSheet }) {
  return (
    <section className="space-y-2">
      <h3 className="font-medium text-sm">
        {sheet.name}{" "}
        <span className="text-muted-foreground">
          · {sheet.rows} {sheet.rows === 1 ? "row" : "rows"}
          {sheet.formulas ? ` · ${sheet.formulas} ${sheet.formulas === 1 ? "formula" : "formulas"}` : ""}
        </span>
      </h3>
      <Grid rows={sheet.preview} />
      {sheet.rows > sheet.preview.length ? (
        <p className="text-muted-foreground text-xs">Showing the first {sheet.preview.length} rows.</p>
      ) : null}
    </section>
  );
}

function Grid({ rows }: { readonly rows: readonly string[][] }) {
  const cols = Math.max(0, ...rows.map((r) => r.length));
  if (rows.length === 0 || cols === 0) return <p className="text-muted-foreground text-sm">Empty.</p>;
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full border-collapse text-sm">
        <tbody>
          {rows.map((r, ri) => (
            <tr className={ri === 0 ? "bg-muted/60 font-medium" : "odd:bg-muted/20"} key={`r${ri}`}>
              {Array.from({ length: cols }, (_, ci) => (
                <td className="max-w-64 truncate border-r border-b px-2 py-1 last:border-r-0" key={`c${ci}`}>
                  {r[ci] ?? ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
