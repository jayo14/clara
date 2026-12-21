---
description: Produce real DOCX, XLSX, PPTX, PDF or CSV files in the sandbox and verify them before reporting.
metadata:
  version: "1"
---

# Office artifacts

Generate files with scripts in the sandbox; never hand back an outline pretending to be a file.

## Tooling (install into the workspace if missing)

| Output | Node.js | Python |
| --- | --- | --- |
| DOCX | `docx` | `python-docx` |
| XLSX | `exceljs` | `openpyxl` |
| PPTX | `pptxgenjs` | `python-pptx` |
| PDF | `pdfkit` | `reportlab` |
| Charts | — | `matplotlib` (save PNG, embed) |

Check what's available first (`node -v`, `python3 -c "import docx"`). Installing packages may need network access; if it is unavailable, return `blocked` naming the missing package.

## Procedure

1. Outline the content and structure first (sections, sheets, slides).
2. Write a generation script under `scripts/` and run it. Save outputs under `outputs/`.
3. **Verify:** reopen the file programmatically (e.g. list slides and their titles, read back sheet ranges and formulas, extract DOCX headings, count PDF pages). Fix and regenerate on any problem.
4. For spreadsheets, use formulas for derived values so the model stays live; label units and assumptions on their own sheet.
5. For decks, one idea per slide, real titles, speaker notes for anything detailed.

List each verified file in `artifacts`, and the verification you ran in `evidence`.
