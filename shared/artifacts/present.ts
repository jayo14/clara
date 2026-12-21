import type { Inspection } from "./inspect";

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
