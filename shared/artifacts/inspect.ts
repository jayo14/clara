import { strFromU8, unzipSync } from "fflate";
import {
  type ArtifactFormat,
  FORMATS,
  formatFromName,
  MAX_ARTIFACT_BYTES,
  MAX_COMPRESSION_RATIO,
  MAX_UNZIPPED_BYTES,
  MAX_ZIP_ENTRIES,
} from "./formats";

/*
 * Trusted inspection of a generated file. The agent says a file is a deck; this code opens it and
 * checks. Nothing here runs the file: OOXML packages are unzipped with hard size limits and read as
 * XML text, PDFs are parsed by pdf-lib. The result is what previews and the agent's verification use.
 */

export class ArtifactRejected extends Error {
  constructor(
    readonly code:
      | "UNSUPPORTED_TYPE"
      | "EMPTY"
      | "TOO_LARGE"
      | "NOT_A_PACKAGE"
      | "WRONG_TYPE"
      | "MACROS"
      | "ZIP_LIMITS"
      | "CORRUPT"
      | "ENCRYPTED"
      | "NOT_TEXT",
    message: string,
  ) {
    super(message);
    this.name = "ArtifactRejected";
  }
}

export interface DocxInspection {
  kind: "docx";
  title?: string;
  headings: { level: number; text: string }[];
  paragraphs: { style?: string; text: string }[];
  /** Tables' cells and the index of the paragraph each one follows (-1 before the first). Absent on files inspected earlier. */
  tableData?: { after: number; rows: string[][] }[];
  wordCount: number;
  tables: number;
  images: number;
}

export interface XlsxSheet {
  name: string;
  dimension?: string;
  rows: number;
  formulas: number;
  /** The first rows of the sheet as display strings, for previews. */
  preview: string[][];
  /** Formulas in the previewed cells, by cell reference. Absent on files inspected earlier. */
  formulaCells?: Record<string, string>;
}

export interface XlsxInspection {
  kind: "xlsx";
  title?: string;
  sheets: XlsxSheet[];
}

export interface PptxInspection {
  kind: "pptx";
  title?: string;
  slides: PptxSlide[];
}

export interface PptxSlide {
  index: number;
  title?: string;
  text: string[];
  images: number;
  hasNotes: boolean;
  /** Speaker notes and the slide's first chart. Absent on files inspected earlier. */
  notes?: string;
  chart?: { title?: string; labels: string[]; values: number[] };
}

export interface PdfInspection {
  kind: "pdf";
  title?: string;
  author?: string;
  pageCount: number;
  pageSizes: { width: number; height: number }[];
}

export interface TextInspection {
  kind: "text";
  format: "csv" | "md" | "txt";
  lines: number;
  excerpt: string;
  /** CSV only: the first rows, split into cells. */
  table?: string[][];
}

export type Inspection = DocxInspection | XlsxInspection | PptxInspection | PdfInspection | TextInspection;

export interface InspectionResult {
  format: ArtifactFormat;
  mediaType: string;
  size: number;
  inspection: Inspection;
  /** Problems a reviewer should fix before delivery. Empty means the checks found nothing. */
  warnings: string[];
}

const PREVIEW_ROWS = 25;
const PREVIEW_COLS = 12;
const MAX_PARAGRAPHS = 200;
const MAX_TABLES = 20;
const MAX_NOTES = 2_000;
const MAX_CHART_POINTS = 12;
const EXCERPT_CHARS = 4_000;

export async function inspectArtifact(name: string, bytes: Uint8Array): Promise<InspectionResult> {
  const format = formatFromName(name);
  if (!format) throw new ArtifactRejected("UNSUPPORTED_TYPE", `Clara can't deliver "${name}": use DOCX, XLSX, PPTX, PDF, CSV, Markdown or text.`);
  if (bytes.byteLength === 0) throw new ArtifactRejected("EMPTY", `${name} is empty.`);
  if (bytes.byteLength > MAX_ARTIFACT_BYTES) {
    throw new ArtifactRejected("TOO_LARGE", `${name} is ${bytes.byteLength} bytes; the limit is ${MAX_ARTIFACT_BYTES}.`);
  }
  const info = FORMATS[format];
  const base = { format, mediaType: info.mediaType, size: bytes.byteLength };
  switch (format) {
    case "docx":
      return withWarnings(base, inspectDocx(openPackage(name, bytes, format)));
    case "xlsx":
      return withWarnings(base, inspectXlsx(openPackage(name, bytes, format)));
    case "pptx":
      return withWarnings(base, inspectPptx(openPackage(name, bytes, format)));
    case "pdf":
      return withWarnings(base, await inspectPdf(name, bytes));
    default:
      return withWarnings(base, inspectText(name, bytes, format));
  }
}

function withWarnings(base: Omit<InspectionResult, "inspection" | "warnings">, inspection: Inspection): InspectionResult {
  return { ...base, inspection, warnings: qualityWarnings(inspection) };
}

/** Text someone still has to fill in, such as "[your survey]" or "[XX]%". */
const PLACEHOLDER = /lorem ipsum|\bTODO\b|\[(?:insert|your|xx+|tbd)\b/i;

/** Defects worth fixing before a file is handed over. These are checks, not taste. */
export function qualityWarnings(i: Inspection): string[] {
  const w: string[] = [];
  switch (i.kind) {
    case "docx":
      if (i.wordCount === 0) w.push("The document has no text.");
      else if (i.headings.length === 0 && i.wordCount > 300) w.push("A long document with no headings: add a structure.");
      if (i.paragraphs.some((p) => PLACEHOLDER.test(p.text))) w.push("Placeholder text is left in the document.");
      break;
    case "xlsx":
      if (i.sheets.length === 0) w.push("The workbook has no sheets.");
      for (const s of i.sheets) {
        if (s.rows === 0) w.push(`Sheet "${s.name}" is empty.`);
        if (s.preview.some((r) => r.some((c) => /^#(REF!|VALUE!|DIV\/0!|NAME\?|N\/A)$/.test(c)))) w.push(`Sheet "${s.name}" shows formula errors.`);
      }
      break;
    case "pptx":
      if (i.slides.length === 0) w.push("The presentation has no slides.");
      i.slides.forEach((s) => {
        if (!s.title && s.text.length === 0 && s.images === 0) w.push(`Slide ${s.index} is blank.`);
        if (s.text.join(" ").split(/\s+/).length > 120) w.push(`Slide ${s.index} is crowded (over 120 words).`);
        if (PLACEHOLDER.test(s.text.join(" "))) w.push(`Slide ${s.index} has placeholder text.`);
      });
      break;
    case "pdf":
      if (i.pageCount === 0) w.push("The PDF has no pages.");
      break;
    case "text":
      if (i.excerpt.trim().length === 0) w.push("The file has no text.");
      break;
  }
  return w;
}

// ── OOXML packages ─────────────────────────────────────────────────────────

type Package = Map<string, string>;

const OOXML_PARTS: Record<"docx" | "xlsx" | "pptx", RegExp> = {
  docx: /^(\[Content_Types\]\.xml|docProps\/core\.xml|word\/document\.xml|word\/media\/.+)$/,
  xlsx: /^(\[Content_Types\]\.xml|docProps\/core\.xml|xl\/workbook\.xml|xl\/_rels\/workbook\.xml\.rels|xl\/sharedStrings\.xml|xl\/worksheets\/[^/]+\.xml)$/,
  pptx: /^(\[Content_Types\]\.xml|docProps\/core\.xml|ppt\/presentation\.xml|ppt\/_rels\/presentation\.xml\.rels|ppt\/slides\/[^/]+\.xml|ppt\/slides\/_rels\/[^/]+\.rels|ppt\/notesSlides\/[^/]+\.xml|ppt\/charts\/chart[^/]*\.xml)$/,
};

function openPackage(name: string, bytes: Uint8Array, format: "docx" | "xlsx" | "pptx"): Package {
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04)) {
    throw new ArtifactRejected("NOT_A_PACKAGE", `${name} is not a ${format.toUpperCase()} file (no ZIP header).`);
  }
  let entries = 0;
  let total = 0;
  const names: string[] = [];
  const wanted = OOXML_PARTS[format];
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter(f) {
        entries += 1;
        names.push(f.name);
        if (entries > MAX_ZIP_ENTRIES) throw new ArtifactRejected("ZIP_LIMITS", `${name} has more than ${MAX_ZIP_ENTRIES} parts.`);
        if (!wanted.test(f.name)) return false;
        // Media is counted, not read.
        if (/\/media\//.test(f.name)) return false;
        total += f.originalSize;
        if (total > MAX_UNZIPPED_BYTES) throw new ArtifactRejected("ZIP_LIMITS", `${name} expands past ${MAX_UNZIPPED_BYTES} bytes.`);
        if (f.size > 0 && f.originalSize / f.size > MAX_COMPRESSION_RATIO) {
          throw new ArtifactRejected("ZIP_LIMITS", `${name} has a part that expands ${Math.round(f.originalSize / f.size)}x.`);
        }
        return true;
      },
    });
  } catch (e) {
    if (e instanceof ArtifactRejected) throw e;
    throw new ArtifactRejected("CORRUPT", `${name} could not be opened: ${(e as Error).message}`);
  }
  const pkg: Package = new Map();
  for (const [k, v] of Object.entries(files)) pkg.set(k, strFromU8(v));
  pkg.set("__names__", names.join("\n"));

  const types = pkg.get("[Content_Types].xml");
  if (!types) throw new ArtifactRejected("CORRUPT", `${name} has no [Content_Types].xml.`);
  if (/vbaProject|macroEnabled/i.test(types) || names.some((n) => /vbaProject\.bin$/i.test(n))) {
    throw new ArtifactRejected("MACROS", `${name} contains macros; Clara only delivers macro-free files.`);
  }
  const main = FORMATS[format].mainPart;
  if (main && !types.includes(main)) {
    throw new ArtifactRejected("WRONG_TYPE", `${name} is named .${format} but its package is a different Office type.`);
  }
  return pkg;
}

function partNames(pkg: Package): string[] {
  return (pkg.get("__names__") ?? "").split("\n");
}

export function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    const k = e.toLowerCase();
    if (k === "amp") return "&";
    if (k === "lt") return "<";
    if (k === "gt") return ">";
    if (k === "quot") return '"';
    if (k === "apos") return "'";
    const code = k.startsWith("#x") ? Number.parseInt(k.slice(2), 16) : Number.parseInt(k.slice(1), 10);
    return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\s${name.replace(":", "\\:")}="([^"]*)"`));
  return m ? decodeXml(m[1] as string) : undefined;
}

/** Concatenated text of every `<prefix:t>` run inside a fragment. */
function runText(xml: string, prefix: "w" | "a"): string {
  const re = new RegExp(`<${prefix}:t(?:\\s[^>]*)?>([\\s\\S]*?)</${prefix}:t>`, "g");
  let out = "";
  for (const m of xml.matchAll(re)) out += decodeXml(m[1] as string);
  return out;
}

function coreTitle(pkg: Package): string | undefined {
  const core = pkg.get("docProps/core.xml");
  const m = core?.match(/<dc:title>([\s\S]*?)<\/dc:title>/);
  const t = m ? decodeXml(m[1] as string).trim() : "";
  return t || undefined;
}

function inspectDocx(pkg: Package): DocxInspection {
  const doc = pkg.get("word/document.xml");
  if (!doc) throw new ArtifactRejected("CORRUPT", "The document has no word/document.xml.");
  const headings: DocxInspection["headings"] = [];
  const paragraphs: DocxInspection["paragraphs"] = [];
  const tableData: NonNullable<DocxInspection["tableData"]> = [];
  let words = 0;
  let tableEnd = 0;
  for (const m of doc.matchAll(/<w:tbl>|<w:p[\s>][\s\S]*?<\/w:p>/g)) {
    if (m[0] === "<w:tbl>") {
      if (m.index < tableEnd) continue; // a table inside a table
      const end = doc.indexOf("</w:tbl>", m.index);
      tableEnd = end === -1 ? doc.length : end;
      if (tableData.length < MAX_TABLES) tableData.push({ after: paragraphs.length - 1, rows: tableRows(doc.slice(m.index, tableEnd)) });
      continue;
    }
    const p = m[0];
    const inTable = m.index < tableEnd;
    const text = runText(p, "w").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const style = p.match(/<w:pStyle\s+w:val="([^"]+)"/)?.[1];
    words += text.split(" ").length;
    const level = headingLevel(style);
    if (level !== undefined) headings.push({ level, text });
    // A table's text is shown as the table.
    if (!inTable && paragraphs.length < MAX_PARAGRAPHS) paragraphs.push(style ? { style, text } : { text });
  }
  const title = coreTitle(pkg) ?? headings.find((h) => h.level === 0)?.text;
  return {
    kind: "docx",
    ...(title ? { title } : {}),
    headings,
    paragraphs,
    tableData,
    wordCount: words,
    tables: (doc.match(/<w:tbl>/g) ?? []).length,
    images: partNames(pkg).filter((n) => n.startsWith("word/media/")).length,
  };
}

function tableRows(xml: string): string[][] {
  return [...xml.matchAll(/<w:tr[\s>][\s\S]*?<\/w:tr>/g)]
    .slice(0, PREVIEW_ROWS)
    .map((row) => [...row[0].matchAll(/<w:tc[\s>][\s\S]*?<\/w:tc>/g)].slice(0, PREVIEW_COLS).map((cell) => runText(cell[0], "w").replace(/\s+/g, " ").trim()));
}

function headingLevel(style: string | undefined): number | undefined {
  if (!style) return undefined;
  if (/^title$/i.test(style)) return 0;
  const m = style.match(/^heading\s?(\d)$/i);
  return m ? Number(m[1]) : undefined;
}

function relsMap(xml: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of (xml ?? "").matchAll(/<Relationship\s[^>]*>/g)) {
    const id = attr(m[0], "Id");
    const target = attr(m[0], "Target");
    if (id && target) map.set(id, target);
  }
  return map;
}

function resolvePart(baseDir: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = `${baseDir}/${target}`.split("/");
  const out: string[] = [];
  for (const p of parts) {
    if (p === "..") out.pop();
    else if (p && p !== ".") out.push(p);
  }
  return out.join("/");
}

/** "AB12" → zero-based column 27. */
export function columnIndex(ref: string): number {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function inspectXlsx(pkg: Package): XlsxInspection {
  const wb = pkg.get("xl/workbook.xml");
  if (!wb) throw new ArtifactRejected("CORRUPT", "The workbook has no xl/workbook.xml.");
  const rels = relsMap(pkg.get("xl/_rels/workbook.xml.rels"));
  const shared: string[] = [];
  for (const m of (pkg.get("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    let s = "";
    for (const t of (m[1] as string).matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) s += decodeXml(t[1] as string);
    shared.push(s);
  }
  const sheets: XlsxSheet[] = [];
  for (const m of wb.matchAll(/<sheet\s[^>]*>/g)) {
    const name = attr(m[0], "name") ?? `Sheet${sheets.length + 1}`;
    const rid = attr(m[0], "r:id");
    const target = rid ? rels.get(rid) : undefined;
    const xml = target ? pkg.get(resolvePart("xl", target)) : undefined;
    sheets.push(readSheet(name, xml ?? "", shared));
  }
  const title = coreTitle(pkg);
  return { kind: "xlsx", ...(title ? { title } : {}), sheets };
}

function readSheet(name: string, xml: string, shared: string[]): XlsxSheet {
  const dimension = xml.match(/<dimension\s+ref="([^"]+)"/)?.[1];
  const preview: string[][] = [];
  const formulaCells: Record<string, string> = {};
  let rows = 0;
  let formulas = 0;
  for (const r of xml.matchAll(/<row\s[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const body = r[1] ?? "";
    if (!/<c[\s>]/.test(body)) continue;
    rows += 1;
    formulas += (body.match(/<f[\s>]/g) ?? []).length;
    if (preview.length >= PREVIEW_ROWS) continue;
    const row: string[] = [];
    for (const c of body.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const tag = `<c ${c[1]}>`;
      const ref = attr(tag, "r");
      const col = ref ? columnIndex(ref) : row.length;
      if (col >= PREVIEW_COLS) continue;
      const inner = c[2] ?? "";
      const type = attr(tag, "t");
      const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let value = "";
      if (type === "s" && v !== undefined) value = shared[Number(v)] ?? "";
      else if (type === "inlineStr") value = [...inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((t) => decodeXml(t[1] as string)).join("");
      else if (type === "b" && v !== undefined) value = v === "1" ? "TRUE" : "FALSE";
      else if (v !== undefined) value = decodeXml(v);
      while (row.length < col) row.push("");
      row[col] = value;
      const formula = inner.match(/<f(?:\s[^>]*)?>([\s\S]*?)<\/f>/)?.[1];
      if (formula && ref) formulaCells[ref] = `=${decodeXml(formula)}`;
    }
    preview.push(row);
  }
  return { name, ...(dimension ? { dimension } : {}), rows, formulas, preview, formulaCells };
}

function inspectPptx(pkg: Package): PptxInspection {
  const pres = pkg.get("ppt/presentation.xml");
  if (!pres) throw new ArtifactRejected("CORRUPT", "The presentation has no ppt/presentation.xml.");
  const rels = relsMap(pkg.get("ppt/_rels/presentation.xml.rels"));
  const slides: PptxInspection["slides"] = [];
  for (const m of pres.matchAll(/<p:sldId\s[^>]*>/g)) {
    const rid = attr(m[0], "r:id");
    const target = rid ? rels.get(rid) : undefined;
    if (!target) continue;
    const path = resolvePart("ppt", target);
    const xml = pkg.get(path) ?? "";
    const file = path.split("/").pop() ?? "";
    const slideRels = pkg.get(`ppt/slides/_rels/${file}.rels`) ?? "";
    let title: string | undefined;
    const text: string[] = [];
    for (const sp of xml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)) {
      const shape = sp[0];
      const isTitle = /<p:ph\s[^>]*type="(title|ctrTitle)"/.test(shape);
      const paras = [...shape.matchAll(/<a:p>[\s\S]*?<\/a:p>/g)].map((p) => runText(p[0], "a").replace(/\s+/g, " ").trim()).filter(Boolean);
      if (isTitle && !title && paras.length > 0) title = paras.join(" ");
      else text.push(...paras);
    }
    // Decks built without placeholders: the first line stands in as the title.
    if (!title && text.length > 0) title = text.shift();
    const slideParts = [...relsMap(slideRels).values()].map((t) => resolvePart("ppt/slides", t));
    const notesPart = slideParts.find((n) => n.startsWith("ppt/notesSlides/"));
    const notes = notesPart ? readNotes(pkg.get(notesPart) ?? "") : "";
    const chartPart = slideParts.find((n) => n.startsWith("ppt/charts/"));
    const chart = chartPart ? readChart(pkg.get(chartPart) ?? "") : undefined;
    slides.push({
      index: slides.length + 1,
      ...(title ? { title } : {}),
      text,
      images: (xml.match(/<p:pic>/g) ?? []).length,
      hasNotes: /relationships\/notesSlide"/.test(slideRels),
      ...(notes ? { notes } : {}),
      ...(chart ? { chart } : {}),
    });
  }
  const title = coreTitle(pkg) ?? slides[0]?.title;
  return { kind: "pptx", ...(title ? { title } : {}), slides };
}

/** The text of the notes placeholder, without the slide number PowerPoint adds. */
function readNotes(xml: string): string {
  const body = [...xml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)].find((s) => /<p:ph\s[^>]*type="body"/.test(s[0]))?.[0] ?? "";
  return [...body.matchAll(/<a:p>[\s\S]*?<\/a:p>/g)]
    .map((p) => runText(p[0], "a").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX_NOTES);
}

/** The first series of a chart, from the values Office caches in the chart part. */
function readChart(xml: string): PptxSlide["chart"] {
  const series = xml.match(/<c:ser>[\s\S]*?<\/c:ser>/)?.[0];
  if (!series) return undefined;
  const points = (tag: string) =>
    [...(series.match(new RegExp(`<c:${tag}>[\\s\\S]*?</c:${tag}>`))?.[0] ?? "").matchAll(/<c:pt\s[^>]*>[\s\S]*?<c:v>([\s\S]*?)<\/c:v>/g)]
      .slice(0, MAX_CHART_POINTS)
      .map((m) => decodeXml(m[1] as string));
  const values = points("val").map(Number);
  if (values.length === 0 || values.some((v) => !Number.isFinite(v))) return undefined;
  const title = runText(xml.match(/<c:title>[\s\S]*?<\/c:title>/)?.[0] ?? "", "a").trim();
  return { ...(title ? { title } : {}), labels: points("cat"), values };
}

// ── PDF ────────────────────────────────────────────────────────────────────

async function inspectPdf(name: string, bytes: Uint8Array): Promise<PdfInspection> {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  if (!head.includes("%PDF-")) throw new ArtifactRejected("WRONG_TYPE", `${name} is not a PDF (no %PDF header).`);
  const { PDFDocument, EncryptedPDFError } = await import("pdf-lib");
  let doc: Awaited<ReturnType<typeof PDFDocument.load>>;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e) {
    if (e instanceof EncryptedPDFError) throw new ArtifactRejected("ENCRYPTED", `${name} is encrypted; deliver an unprotected PDF.`);
    throw new ArtifactRejected("CORRUPT", `${name} could not be parsed as a PDF: ${(e as Error).message}`);
  }
  const pages = doc.getPages();
  const title = doc.getTitle()?.trim();
  const author = doc.getAuthor()?.trim();
  return {
    kind: "pdf",
    ...(title ? { title } : {}),
    ...(author ? { author } : {}),
    pageCount: pages.length,
    pageSizes: pages.slice(0, 50).map((p) => {
      const { width, height } = p.getSize();
      return { width: Math.round(width), height: Math.round(height) };
    }),
  };
}

// ── Text formats ───────────────────────────────────────────────────────────

function inspectText(name: string, bytes: Uint8Array, format: "csv" | "md" | "txt"): TextInspection {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ArtifactRejected("NOT_TEXT", `${name} is not UTF-8 text.`);
  }
  // biome-ignore lint/suspicious/noControlCharactersInRegex: binary data check
  if (/\u0000/.test(text)) throw new ArtifactRejected("NOT_TEXT", `${name} contains binary data.`);
  const lines = text.replace(/\r?\n$/, "").split(/\r?\n/);
  const excerpt = text.length > EXCERPT_CHARS ? `${text.slice(0, EXCERPT_CHARS)}…` : text;
  const result: TextInspection = { kind: "text", format, lines: lines.length, excerpt };
  if (format === "csv") result.table = parseCsv(text, PREVIEW_ROWS).map((r) => r.slice(0, PREVIEW_COLS));
  return result;
}

/** RFC 4180 CSV, enough for previews: quoted fields, doubled quotes, CRLF. */
export function parseCsv(text: string, maxRows = Number.POSITIVE_INFINITY): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length && rows.length < maxRows; i++) {
    const ch = text[i] as string;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if ((field || row.length > 0) && rows.length < maxRows) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}
