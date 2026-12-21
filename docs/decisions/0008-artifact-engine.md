# 0008. Artifacts are inspected by trusted code and stored privately

Status: Accepted (2026-12-21)

## Context
Milestone 6: deliverables must be real files (PRODUCT_SPEC §8): a deck is a .pptx, never a Markdown
outline. Specialists generate files in their sandbox, but a sandbox is temporary, belongs to one
subagent, and the person can't download from it. The model's own claim that "the report is done" is
not evidence (principle 6, verification over assumption).

## Decision
- **One delivery path:** `publish_artifact` (document-analyst, developer and Clara). It reads the file
  from the sandbox, and trusted code in `shared/artifacts/inspect.ts` opens it before anything is
  stored. Files are filed under the conversation's root session, so files from any specialist show up
  in the same chat.
- **Inspection, not trust:** DOCX/XLSX/PPTX are unzipped with fflate under hard limits (50 MB file,
  200 MB expanded, 5,000 parts, 200× per-part ratio) and read as XML: headings and text, sheets with
  rows, formulas and a cell preview, slides with titles, text and notes. PDFs are parsed with pdf-lib
  (pages, sizes, title). CSV, Markdown and text must be UTF-8. A file whose bytes don't match its
  extension, a corrupt or encrypted file, or a macro-enabled package is rejected and not stored.
  Quality warnings (placeholder text, blank slides, formula errors, empty sheets) go back to the agent
  to fix.
- **Registry:** an `artifact` row per version (name, format, size, SHA-256, inspection, warnings,
  storage key). Same name in the same chat means a new version; identical bytes return the existing
  version, so retried tool calls never duplicate. A chat's artifacts can only belong to one owner.
- **Storage:** Vercel Blob with `access: "private"` when `BLOB_READ_WRITE_TOKEN` is set. Locally,
  bytes go to the `artifact_content` table so the loop works without Blob. On Vercel without a token,
  publishing fails rather than filling Postgres.
- **Access:** the only way to the bytes is `GET /api/artifacts/:id/download`, which checks the signed-in
  owner (someone else's file and a missing file both answer 404). Office files always download; PDF
  and text can show inline. Downloads send `nosniff`, `private, no-store`, a sandboxing CSP for
  non-PDF types, and text is never served as HTML.
- **Verification in delegation:** after a `delegate` call, Clara receives `deliveredFiles` (what was
  really stored during the call) and `unpublishedClaims` (deliverables a specialist listed but never
  published). Instructions tell Clara to only report files that were delivered.
- **Generators:** the document-analyst's sandbox template preinstalls docx, exceljs, pptxgenjs and
  pdfkit (`prepare`), best effort so a registry outage never blocks a build.

## Consequences
- Previews come from Clara's own inspection: an outline of a document, sheet grids, slide cards,
  and the browser's PDF viewer. They are faithful to content, not pixel-perfect layout. Rendering
  pages to images (LibreOffice in the Vercel Sandbox template) is the next step for visual checks.
- Ownership rides on the web principal. Local runs without a signed-in user still store files, with
  no owner, and the web app never serves them.
- Deleting a user cascades their artifact rows; Blob objects are left behind until a cleanup job
  (milestone 10) removes orphaned keys.
- Agents can't publish arbitrary types (no HTML or SVG), which keeps downloads from becoming an XSS
  vector. New formats need an inspector first.
