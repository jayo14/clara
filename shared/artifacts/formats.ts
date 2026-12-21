/*
 * The file formats Clara delivers as artifacts (PRODUCT_SPEC §8, MVP row) and the limits every
 * artifact must meet. Pure data and helpers, shared by the agent runtime and the web app.
 */

export type ArtifactFormat = "docx" | "xlsx" | "pptx" | "pdf" | "csv" | "md" | "txt";

export interface FormatInfo {
  format: ArtifactFormat;
  mediaType: string;
  label: string;
  /** OOXML main part content type; the package must declare it. */
  mainPart?: string;
  /** Text formats are previewed as text; binary formats need inspection. */
  text: boolean;
}

export const FORMATS: Record<ArtifactFormat, FormatInfo> = {
  docx: {
    format: "docx",
    mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    label: "Word document",
    mainPart: "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml",
    text: false,
  },
  xlsx: {
    format: "xlsx",
    mediaType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    label: "Excel workbook",
    mainPart: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml",
    text: false,
  },
  pptx: {
    format: "pptx",
    mediaType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    label: "PowerPoint presentation",
    mainPart: "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml",
    text: false,
  },
  pdf: { format: "pdf", mediaType: "application/pdf", label: "PDF", text: false },
  csv: { format: "csv", mediaType: "text/csv; charset=utf-8", label: "CSV", text: true },
  md: { format: "md", mediaType: "text/markdown; charset=utf-8", label: "Markdown", text: true },
  txt: { format: "txt", mediaType: "text/plain; charset=utf-8", label: "Text", text: true },
};

/** Largest artifact Clara stores. */
export const MAX_ARTIFACT_BYTES = 50 * 1024 * 1024;
/** Largest total uncompressed size of the parts we read from an OOXML package. */
export const MAX_UNZIPPED_BYTES = 200 * 1024 * 1024;
/** Most entries an OOXML package may hold. */
export const MAX_ZIP_ENTRIES = 5_000;
/** A part that expands more than this many times is treated as a zip bomb. */
export const MAX_COMPRESSION_RATIO = 200;

/** The format named by a file's extension, or undefined when Clara doesn't deliver that type. */
export function formatFromName(name: string): ArtifactFormat | undefined {
  const ext = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  if (ext === "markdown") return "md";
  return ext && ext in FORMATS ? (ext as ArtifactFormat) : undefined;
}

/**
 * A safe display and storage name: the last path segment, no control characters or separators,
 * at most 120 characters, keeping the extension.
 */
export function safeArtifactName(input: string): string {
  const base = input.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point
    .replace(/[\u0000-\u001f\u007f"<>|:*?]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  if (cleaned.length <= 120) return cleaned;
  const ext = cleaned.match(/\.[a-z0-9]{1,8}$/i)?.[0] ?? "";
  return `${cleaned.slice(0, 120 - ext.length).trimEnd()}${ext}`;
}
