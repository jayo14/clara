"use client";

import { type ReactNode, useState } from "react";
import { columnName } from "@shared/artifacts/present";
import type { FileDetail } from "@/lib/work-types";
import { cn } from "@/lib/utils";
import { ChecksCard, HatsCard } from "../cards";
import { agentName, standing, useTask } from "../session";
import { Thread } from "../thread";
import { downloadUrl, useHat, useSurfaceFile } from "./file";
import { FilePicker } from "./file-picker";
import { ActionLink, ChatColumn, Empty, SurfaceHeader, WorkCard } from "./shell";

export function SheetWork() {
  const task = useTask();
  const hat = useHat("document-analyst", "document");
  const { files, id, detail, failed } = useSurfaceFile("sheet");
  const edited = Object.entries(detail?.edited ?? {});
  const inspection = detail?.inspection;
  const formulas = (sheet: string) => (inspection?.kind === "xlsx" ? inspection.sheets.find((s) => s.name === sheet)?.formulaCells : undefined) ?? {};
  return (
    <>
      <ChatColumn placeholder="Ask Clara to change this sheet" standing={standing(task, { working: "Editing" })}>
        <Thread
          after={
            detail ? (
              <>
                {edited.length > 0 ? <HatsCard label="Cells Clara edited" rows={edited.map(([sheet, refs]) => ({ key: sheet, hat, title: edited.length > 1 ? sheet : agentName(hat), detail: `${listCells(refs)}${refs.some((r) => formulas(sheet)[r]) ? ", with the formula in the bar" : ""}`, state: "done" }))} size="narrow" /> : null}
                <ChecksCard checks={detail.checks} title="Checked" />
              </>
            ) : null
          }
          hat={hat}
          size="narrow"
        />
      </ChatColumn>
      <WorkCard
        header={
          <SurfaceHeader surface="sheet">
            {detail ? (
              <ActionLink download={detail.file.name} href={downloadUrl(detail.file.id)} primary>
                Export {detail.file.format.toUpperCase()}
              </ActionLink>
            ) : null}
          </SurfaceHeader>
        }
      >
        {detail ? <Grid detail={detail} key={detail.file.id} picker={<FilePicker detail={detail} files={files} />} /> : <Empty title={failed ? "This sheet didn't open" : id ? "Opening the sheet…" : "No sheet yet"}>{id ? (failed ? "Reload the page to try again." : "") : "Ask Clara for a spreadsheet, or give her one to work on. Its cells and formulas show here."}</Empty>}
      </WorkCard>
    </>
  );
}

const listCells = (refs: readonly string[]) => (refs.length <= 4 ? refs.join(", ").replace(/, ([^,]+)$/, " and $1") : `${refs.slice(0, 3).join(", ")} and ${refs.length - 3} more`);

/** A last row that sums up the ones above it stands out. */
const TOTAL = /^(grand )?(totals?|average|mean|sum)\b/i;
const NUMBER = /^[-+(]?[$€£₦]?\s?[\d,]*\.?\d+\s?%?\)?$/;

function Grid({ detail, picker }: { readonly detail: FileDetail; readonly picker: ReactNode }) {
  const { inspection, edited } = detail;
  const sheets =
    inspection.kind === "xlsx"
      ? inspection.sheets.map((s) => ({ name: s.name, rows: s.preview, total: s.rows, formulas: s.formulaCells ?? {} }))
      : inspection.kind === "text"
        ? [{ name: detail.file.name.replace(/\.[^.]+$/, ""), rows: inspection.table ?? [], total: inspection.lines, formulas: {} as Record<string, string> }]
        : [];
  const [at, setAt] = useState(() => Math.max(0, sheets.findIndex((s) => (edited[s.name]?.length ?? 0) > 0)));
  const sheet = sheets[at];
  const marks = edited[sheet?.name ?? ""] ?? [];
  const [cell, setCell] = useState(() => marks[0] ?? Object.keys(sheet?.formulas ?? {})[0] ?? "A1");
  if (!sheet) return <Empty title="Nothing to show">This file has no sheets.</Empty>;
  const width = Math.max(1, ...sheet.rows.map((r) => r.length));
  const columns = Array.from({ length: width }, (_, i) => i);
  const [, letters = "A", digits = "1"] = cell.match(/^([A-Z]+)(\d+)$/) ?? [];
  const column = columns.findIndex((c) => columnName(c) === letters);
  const row = Number(digits) - 1;
  const formula = sheet.formulas[cell];
  const move = (dx: number, dy: number) => {
    const next = `${columnName(Math.max(0, Math.min(width - 1, column + dx)))}${Math.max(0, Math.min(sheet.rows.length - 1, row + dy)) + 1}`;
    setCell(next);
    document.getElementById(`cell-${next}`)?.focus();
  };
  return (
    <>
      <div className="flex flex-none flex-wrap items-center gap-2.5 border-line-soft border-b px-4 py-2.5">
        <span className="rounded-[8px] bg-linen px-2.75 py-1 font-mono font-semibold text-[12.5px]">{cell}</span>
        <span className="text-faint italic">fx</span>
        <span className="min-w-45 flex-1 break-all font-mono text-[12.5px]">{formula ? `=${formula.replace(/^=/, "")}` : (sheet.rows[row]?.[column] ?? "")}</span>
        {picker}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <div className="w-fit min-w-full overflow-clip rounded-[16px] border">
          {/* biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the cells are selectable, as in a spreadsheet */}
          <table
            aria-label={sheet.name}
            className="w-full border-separate border-spacing-0 bg-card text-[13.5px]"
            onKeyDown={(e) => {
              const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
              if (!by) return;
              e.preventDefault();
              move(by[0] as number, by[1] as number);
            }}
            role="grid"
          >
            <thead>
              <tr>
                <th className="w-9 border-r border-b bg-panel">
                  <span className="sr-only">Row</span>
                </th>
                {columns.map((c) => (
                  <th className={cn("border-b bg-panel p-1.75 font-medium text-muted-foreground", c < width - 1 && "border-r")} key={c} scope="col">
                    {columnName(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((values, r) => (
                <tr key={`${r + 1}`}>
                  <th className="w-9 border-r border-b bg-panel font-medium text-[12px] text-muted-foreground" scope="row">
                    {r + 1}
                  </th>
                  {columns.map((c) => {
                    const value = values[c] ?? "";
                    const ref = `${columnName(c)}${r + 1}`;
                    const on = ref === cell;
                    return (
                      <td
                        aria-selected={on}
                        className={cn(
                          "max-w-80 cursor-cell truncate border-r border-r-line-soft border-b px-2.5 py-2.25",
                          r === 0 ? "bg-panel-faint font-semibold" : "border-b-line-soft",
                          r > 0 && r === sheet.rows.length - 1 && TOTAL.test(values[0] ?? "") && "font-semibold",
                          r > 0 && NUMBER.test(value) && "text-right",
                          marks.includes(ref) && "bg-sage",
                          on && "bg-white outline-2 outline-primary -outline-offset-2",
                        )}
                        id={`cell-${ref}`}
                        key={ref}
                        onClick={() => setCell(ref)}
                        onFocus={() => setCell(ref)}
                        role="gridcell"
                        tabIndex={on ? 0 : -1}
                        title={value.length > 40 ? value : undefined}
                      >
                        {value}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {sheet.total > sheet.rows.length ? (
          <p className="pt-3 text-[12.5px] text-muted-foreground">
            The first {sheet.rows.length} of {sheet.total.toLocaleString("en-US")} rows. Export the file for the rest.
          </p>
        ) : null}
      </div>
      <div className="flex flex-none gap-1.5 overflow-x-auto border-line-soft border-t bg-panel-soft px-4 py-2.5" role="tablist">
        {sheets.map((s, i) => (
          <button
            aria-selected={i === at}
            className={cn("whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px]", i === at ? "bg-primary font-semibold text-white" : "text-ink-dim hover:text-foreground")}
            key={s.name}
            onClick={() => {
              setAt(i);
              setCell(edited[s.name]?.[0] ?? "A1");
            }}
            role="tab"
            type="button"
          >
            {s.name}
          </button>
        ))}
      </div>
    </>
  );
}
