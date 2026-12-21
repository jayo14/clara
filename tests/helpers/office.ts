/*
 * Real Office and PDF files for inspection tests, built with the same libraries the
 * document-analyst uses in its sandbox.
 */

export async function sampleDocx(): Promise<Uint8Array> {
  const { Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun } = await import("docx");
  const doc = new Document({
    title: "Market report",
    sections: [
      {
        children: [
          new Paragraph({ text: "Market report", heading: HeadingLevel.TITLE }),
          new Paragraph({ text: "Summary", heading: HeadingLevel.HEADING_1 }),
          new Paragraph({ children: [new TextRun("Demand grew 12% & margins held.")] }),
          new Paragraph({ text: "Sources", heading: HeadingLevel.HEADING_2 }),
          new Table({ rows: [new TableRow({ children: [new TableCell({ children: [new Paragraph("a")] })] })] }),
        ],
      },
    ],
  });
  return new Uint8Array(await Packer.toBuffer(doc));
}

export async function sampleXlsx(): Promise<Uint8Array> {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.title = "Budget";
  const ws = wb.addWorksheet("Q1 <plan>");
  ws.addRow(["Item", "Cost", "Approved"]);
  ws.addRow(["Laptops", 1200, true]);
  ws.addRow(["Desks", 300, false]);
  ws.getCell("A4").value = "Total";
  ws.getCell("B4").value = { formula: "SUM(B2:B3)", result: 1500 };
  wb.addWorksheet("Notes").getCell("C2").value = "see Q1";
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

export async function samplePptx(): Promise<Uint8Array> {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.title = "Pitch";
  const s1 = pptx.addSlide();
  s1.addText("Clara pitch", { x: 1, y: 1, w: 8, h: 1, fontSize: 36 });
  s1.addText("An operator that finishes the job", { x: 1, y: 2.5, w: 8, h: 1 });
  const s2 = pptx.addSlide();
  s2.addText("Market", { x: 1, y: 0.5, w: 8, h: 1 });
  s2.addText("SMBs want outcomes", { x: 1, y: 2, w: 8, h: 1 });
  s2.addNotes("Speak to the TAM here");
  const out = (await pptx.write({ outputType: "uint8array" })) as Uint8Array;
  return out;
}

export async function samplePdf(pages = 2): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  // No creation or modification dates, so the same input gives the same bytes.
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.setTitle("Cited report");
  doc.setAuthor("Clara");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const page = doc.addPage([612, 792]);
    page.drawText(`Page ${i + 1}`, { x: 72, y: 720, size: 18, font });
  }
  return doc.save();
}
