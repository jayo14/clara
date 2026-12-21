---
description: Produce real DOCX, XLSX, PPTX, PDF, CSV or Markdown files in the sandbox, inspect them, and deliver them with publish_artifact.
metadata:
  version: "2"
---

# Office artifacts

Generate files with scripts in the sandbox; never hand back an outline pretending to be a file. A
file only reaches the user when `publish_artifact` accepts it.

## Tooling

The generators are preinstalled in `.clara/office-toolkit` (Node.js). Run scripts with
`NODE_PATH=.clara/office-toolkit/node_modules node scripts/<name>.cjs`. If that folder is missing
(local runs), install into it: `npm install --prefix .clara/office-toolkit docx exceljs pptxgenjs pdfkit`.

| Output | Node.js (preinstalled) | Python (if available) |
| --- | --- | --- |
| DOCX | `docx` | `python-docx` |
| XLSX | `exceljs` | `openpyxl` |
| PPTX | `pptxgenjs` | `python-pptx` |
| PDF | `pdfkit` | `reportlab` |
| Charts | — | `matplotlib` (save PNG, embed) |

If a package can't be installed (no network), return `blocked` naming it.

## Procedure

1. Outline the content and structure first (sections, sheets, slides).
2. Write a generation script under `scripts/` and run it. Save outputs under `outputs/` with a clear,
   human file name (`outputs/q3-market-report.docx`, not `outputs/out.docx`).
3. Set document metadata: the title (DOCX/PPTX/XLSX core properties, PDF title) is what the user
   sees first.
4. Call `publish_artifact` with the path. It opens the file in trusted code and returns what it
   found: headings and word count, sheets with rows and formulas, slide titles, or page count.
5. **Compare the inspection with the assignment.** Missing sections, a wrong slide count, empty
   sheets, `#REF!`-style errors or placeholder text mean the file isn't done. Fix the script,
   regenerate, and publish again: it becomes the next version. Every `warnings` entry must be fixed
   or explained in your result.
6. If `publish_artifact` rejects the file (wrong type, corrupt, macros, too large), the file is not
   delivered. Fix it; don't rename the problem away.

## Format standards

- **Documents:** real heading styles (Title, Heading 1, Heading 2) so the outline survives; tables
  for tabular data; citations as numbered references when sources were given.
- **Spreadsheets:** formulas for derived values so the model stays live; header row first; units
  and assumptions on their own sheet; no merged cells in data ranges.
- **Decks:** one idea per slide, a real title on every slide, at most ~6 bullets, speaker notes for
  detail. Default 16:9.
- **PDF:** set the title; embed fonts; page numbers on multi-page reports.

## Reporting

List each published file in `artifacts` as its `url` from `publish_artifact` (for example
`/artifacts/abc123`), and put the inspection summary you checked in `evidence`. Clara checks these
against what was actually published; a file you list but never published is reported as missing.
