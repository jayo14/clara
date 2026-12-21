import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { formatFromName, safeArtifactName } from "../shared/artifacts/formats";
import { ArtifactRejected, columnIndex, decodeXml, inspectArtifact, parseCsv } from "../shared/artifacts/inspect";
import { sampleDocx, samplePdf, samplePptx, sampleXlsx } from "./helpers/office";

async function rejected(name: string, bytes: Uint8Array): Promise<string> {
  try {
    await inspectArtifact(name, bytes);
  } catch (e) {
    if (e instanceof ArtifactRejected) return e.code;
    throw e;
  }
  throw new Error("expected a rejection");
}

describe("formats", () => {
  it("maps extensions and keeps names safe", () => {
    expect(formatFromName("Deck.PPTX")).toBe("pptx");
    expect(formatFromName("notes.markdown")).toBe("md");
    expect(formatFromName("run.exe")).toBeUndefined();
    expect(safeArtifactName("../../etc/Report <final>.docx")).toBe("Report final.docx");
    expect(safeArtifactName(`${"a".repeat(300)}.xlsx`)).toHaveLength(120);
    expect(safeArtifactName("...hidden.pdf")).toBe("hidden.pdf");
  });

  it("decodes XML entities and column refs", () => {
    expect(decodeXml("a &amp; b &lt;c&gt; &#233;&#x41;")).toBe("a & b <c> éA");
    expect(columnIndex("A1")).toBe(0);
    expect(columnIndex("AB12")).toBe(27);
  });

  it("parses quoted CSV", () => {
    expect(parseCsv('a,"b,c","say ""hi"""\r\n1,2,3\n')).toEqual([
      ["a", "b,c", 'say "hi"'],
      ["1", "2", "3"],
    ]);
  });
});

describe("inspectArtifact", () => {
  it("reads a real DOCX: title, headings, text, tables", async () => {
    const r = await inspectArtifact("report.docx", await sampleDocx());
    expect(r.format).toBe("docx");
    if (r.inspection.kind !== "docx") throw new Error("kind");
    expect(r.inspection.title).toBe("Market report");
    expect(r.inspection.headings.map((h) => [h.level, h.text])).toEqual([
      [0, "Market report"],
      [1, "Summary"],
      [2, "Sources"],
    ]);
    expect(r.inspection.paragraphs.some((p) => p.text === "Demand grew 12% & margins held.")).toBe(true);
    expect(r.inspection.tables).toBe(1);
    expect(r.warnings).toEqual([]);
  });

  it("reads a real XLSX: sheets, shared strings, formulas", async () => {
    const r = await inspectArtifact("budget.xlsx", await sampleXlsx());
    if (r.inspection.kind !== "xlsx") throw new Error("kind");
    const [q1, notes] = r.inspection.sheets;
    expect(q1?.name).toBe("Q1 <plan>");
    expect(q1?.rows).toBe(4);
    expect(q1?.formulas).toBe(1);
    expect(q1?.preview[0]).toEqual(["Item", "Cost", "Approved"]);
    expect(q1?.preview[1]).toEqual(["Laptops", "1200", "TRUE"]);
    expect(q1?.preview[3]).toEqual(["Total", "1500"]);
    expect(notes?.preview[0]).toEqual(["", "", "see Q1"]);
  });

  it("reads a real PPTX: slides in order with titles and notes", async () => {
    const r = await inspectArtifact("pitch.pptx", await samplePptx());
    if (r.inspection.kind !== "pptx") throw new Error("kind");
    expect(r.inspection.slides.map((s) => s.title)).toEqual(["Clara pitch", "Market"]);
    expect(r.inspection.slides[1]?.text).toEqual(["SMBs want outcomes"]);
    expect(r.inspection.slides[1]?.hasNotes).toBe(true);
  });

  it("reads a real PDF", async () => {
    const r = await inspectArtifact("report.pdf", await samplePdf(3));
    if (r.inspection.kind !== "pdf") throw new Error("kind");
    expect(r.inspection).toMatchObject({ pageCount: 3, title: "Cited report", author: "Clara" });
    expect(r.inspection.pageSizes[0]).toEqual({ width: 612, height: 792 });
  });

  it("previews CSV and Markdown", async () => {
    const csv = await inspectArtifact("data.csv", strToU8("name,score\nAda,9\n"));
    if (csv.inspection.kind !== "text") throw new Error("kind");
    expect(csv.inspection.table).toEqual([["name", "score"], ["Ada", "9"]]);
    const md = await inspectArtifact("notes.md", strToU8("# Title\n\nBody"));
    expect(md.inspection).toMatchObject({ kind: "text", format: "md", lines: 3 });
  });

  it("rejects files that aren't what their name says", async () => {
    expect(await rejected("deck.pptx", await sampleDocx())).toBe("WRONG_TYPE");
    expect(await rejected("deck.pptx", strToU8("# just markdown"))).toBe("NOT_A_PACKAGE");
    expect(await rejected("report.pdf", strToU8("not a pdf"))).toBe("WRONG_TYPE");
    expect(await rejected("tool.exe", strToU8("MZ"))).toBe("UNSUPPORTED_TYPE");
    expect(await rejected("empty.docx", new Uint8Array())).toBe("EMPTY");
    expect(await rejected("bin.csv", new Uint8Array([0xff, 0xfe, 0x00]))).toBe("NOT_TEXT");
  });

  it("rejects macro-enabled packages and zip bombs", async () => {
    const types = '<Types><Override ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
    const macro = zipSync({ "[Content_Types].xml": strToU8(types), "word/document.xml": strToU8("<w:document/>"), "word/vbaProject.bin": new Uint8Array(4) });
    expect(await rejected("m.docx", macro)).toBe("MACROS");
    const bomb = zipSync({ "[Content_Types].xml": strToU8(types), "word/document.xml": new Uint8Array(5_000_000) }, { level: 9 });
    expect(await rejected("b.docx", bomb)).toBe("ZIP_LIMITS");
  });

  it("flags quality problems for the agent to fix", async () => {
    const { Document, Packer, Paragraph } = await import("docx");
    const doc = new Document({ sections: [{ children: [new Paragraph("Lorem ipsum dolor sit amet")] }] });
    const r = await inspectArtifact("draft.docx", new Uint8Array(await Packer.toBuffer(doc)));
    expect(r.warnings).toContain("Placeholder text is left in the document.");
  });
});
