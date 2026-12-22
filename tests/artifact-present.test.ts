import { describe, expect, it } from "vitest";
import { canShowInline, checksFor, columnName, contentDisposition, describeInspection, editedCells, formatBytes } from "../shared/artifacts/present";

describe("artifact presentation", () => {
  it("formats sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  });

  it("describes each kind in one line", () => {
    expect(describeInspection({ kind: "pdf", pageCount: 1, pageSizes: [] })).toBe("1 page");
    expect(describeInspection({ kind: "pptx", slides: [] })).toBe("0 slides");
    expect(
      describeInspection({ kind: "xlsx", sheets: [{ name: "a", rows: 10, formulas: 0, preview: [] }, { name: "b", rows: 5, formulas: 0, preview: [] }] }),
    ).toBe("2 sheets · 15 rows");
    expect(describeInspection({ kind: "docx", headings: [{ level: 1, text: "x" }], paragraphs: [], wordCount: 1200, tables: 0, images: 0 })).toBe(
      "1,200 words · 1 heading",
    );
  });

  it("keeps download headers safe", () => {
    expect(contentDisposition('Q3 "final"\r\n.pdf', false)).toBe(`attachment; filename="Q3 _final___.pdf"; filename*=UTF-8''Q3%20%22final%22%0D%0A.pdf`);
    expect(contentDisposition("Résumé.docx", true)).toMatch(/^inline; filename="R_sum_.docx"; filename\*=UTF-8''R%C3%A9sum%C3%A9.docx$/);
    expect(canShowInline("pdf")).toBe(true);
    expect(canShowInline("docx")).toBe(false);
  });

  it("says what was checked and what still needs attention", () => {
    const deck = { kind: "pptx" as const, slides: [{ index: 1, title: "A", text: ["[XX]%"], images: 0, hasNotes: false }] };
    expect(checksFor(deck, ["Slide 1 has placeholder text."], 10)).toEqual([
      { ok: true, text: "Opened and read the slide" },
      { ok: true, text: "No blank slides" },
      { ok: false, text: "Slide 1 has placeholder text" },
    ]);
    expect(checksFor({ kind: "pdf", pageCount: 9, pageSizes: [] }, [], 214 * 1024)[0]).toEqual({ ok: true, text: "9 pages, 214 KB" });
  });

  it("finds the cells a new version changed", () => {
    const book = (score: string, formula: string) => ({
      kind: "xlsx" as const,
      sheets: [{ name: "Fees", rows: 2, formulas: 1, preview: [["Gateway", "Score"], ["A", score]], formulaCells: { B2: formula } }],
    });
    expect(editedCells(book("8", "=1+7"), book("9", "=1+8"))).toEqual({ Fees: ["B2"] });
    expect(editedCells(book("8", "=1+7"), book("8", "=1+7"))).toEqual({});
    expect(columnName(0) + columnName(25) + columnName(26) + columnName(701)).toBe("AZAAZZ");
  });
});
