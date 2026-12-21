---
description: Write a sourced research report as a Markdown file when the assignment expects a written report.
metadata:
  version: "1"
---

# Cited research report

Write the report to `outputs/<short-topic>-report.md` with `write_file`.

Structure:

1. Title and date
2. Executive summary (5 bullets max, each a conclusion, not a topic)
3. Scope and method (what was searched, what was excluded)
4. Findings, grouped by theme, each claim followed by a numbered citation like `[3]`
5. Open questions and confidence
6. Sources: numbered list, `[n] Title — URL (accessed YYYY-MM-DD)`

Rules: no claim without a source unless marked as analysis; no invented URLs; quote numbers exactly as the source states them. After writing, read the file back to confirm it is complete, then list its path in `artifacts`.
