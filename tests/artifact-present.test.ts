import { describe, expect, it } from "vitest";
import { canShowInline, contentDisposition, describeInspection, formatBytes } from "../shared/artifacts/present";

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
});
