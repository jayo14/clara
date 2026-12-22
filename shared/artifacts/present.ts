import type { Inspection, XlsxInspection } from "./inspect";

/* Display helpers shared by the web app's artifact pages, cards and download route. */

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** One line that says what the file holds, e.g. "8 slides" or "3 sheets · 120 rows". */
export function describeInspection(i: Inspection): string {
  switch (i.kind) {
    case "docx":
      return [plural(i.wordCount, "word"), i.headings.length ? plural(i.headings.length, "heading") : "", i.tables ? plural(i.tables, "table") : ""]
        .filter(Boolean)
        .join(" · ");
    case "xlsx":
      return [plural(i.sheets.length, "sheet"), plural(i.sheets.reduce((n, s) => n + s.rows, 0), "row")].join(" · ");
    case "pptx":
      return plural(i.slides.length, "slide");
    case "pdf":
      return plural(i.pageCount, "page");
    case "text":
      return plural(i.lines, "line");
  }
}

/**
 * Content-Disposition for a download: an ASCII fallback plus the UTF-8 name (RFC 6266/5987).
 * Quotes, backslashes and control characters never reach the header.
 */
export function contentDisposition(name: string, inline: boolean): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** Formats a browser may show inline from Clara's origin. Office files always download. */
export function canShowInline(format: string): boolean {
  return format === "pdf" || format === "txt" || format === "csv" || format === "md";
}

export interface Check {
  ok: boolean;
  text: string;
}

/** What Clara's own inspection confirmed about a file, then what still needs attention. */
export function checksFor(i: Inspection, warnings: readonly string[], size: number): Check[] {
  const passed: string[] = [];
  const has = (pattern: RegExp) => warnings.some((w) => pattern.test(w));
  switch (i.kind) {
    case "pptx":
      passed.push(`Opened and read ${i.slides.length === 1 ? "the slide" : `all ${i.slides.length} slides`}`);
      if (!has(/placeholder/i)) passed.push("No placeholder text left");
      if (!has(/blank/i)) passed.push("No blank slides");
      break;
    case "docx":
      passed.push(`Opened and read ${plural(i.wordCount, "word")}`);
      if (!has(/placeholder/i)) passed.push("No placeholder text left");
      if (i.headings.length > 0) passed.push(`Structured with ${plural(i.headings.length, "heading")}`);
      break;
    case "xlsx": {
      if (!has(/formula errors/i)) passed.push("No formula errors");
      const formulas = i.sheets.reduce((n, s) => n + s.formulas, 0);
      if (formulas > 0) passed.push(`${plural(formulas, "live formula")}, not typed-in results`);
      if (!has(/is empty/i)) passed.push("Every sheet has data");
      break;
    }
    case "pdf":
      passed.push(`${plural(i.pageCount, "page")}, ${formatBytes(size)}`, "Opens as a real PDF");
      break;
    case "text":
      passed.push(`${plural(i.lines, "line")}, ${formatBytes(size)}`);
      break;
  }
  return [...passed.map((text) => ({ ok: true, text })), ...warnings.map((w) => ({ ok: false, text: w.replace(/\.$/, "") }))];
}

/** Zero-based column to letters: 0 is A, 27 is AB. */
export function columnName(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

/** Cells whose value or formula differs from the version before, by sheet name. */
export function editedCells(before: XlsxInspection, after: XlsxInspection): Record<string, string[]> {
  const edited: Record<string, string[]> = {};
  for (const sheet of after.sheets) {
    const old = before.sheets.find((s) => s.name === sheet.name);
    const refs: string[] = [];
    sheet.preview.forEach((row, r) => {
      row.forEach((value, c) => {
        const ref = `${columnName(c)}${r + 1}`;
        if (value !== (old?.preview[r]?.[c] ?? "") || sheet.formulaCells?.[ref] !== old?.formulaCells?.[ref]) refs.push(ref);
      });
    });
    if (refs.length > 0) edited[sheet.name] = refs;
  }
  return edited;
}
