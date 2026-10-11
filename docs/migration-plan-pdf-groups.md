# Migration plan: PDF import (A) + groups (B)

## Coordinate system (A)
- Page data becomes `{ v: 2, strokes, texts }`. Every coordinate and size is in
  **page-width units: page width = 1000**, height = 1000 × (pageHeight / pageWidth).
  Independent of zoom, screen size and the page's physical size, so ink stays
  aligned on screen, in thumbnails and in export.
- Pages get a physical size in PDF points (`width`, `height`). Blank pages are
  A4 (595.28 × 841.89 pt); PDF pages take their PDF page size.
- Existing pages (v1, 840-unit-wide A4 canvas) convert by × 1000/840. A4's aspect
  ratio equals the old canvas ratio, so nothing shifts.

## Schema steps (small, separate deploys)
1. **A1 – additive, all optional:** table `sources`; `pages` + `background`,
   `template`, `sourceId`, `sourcePageIndex`, `sourceHash`, `sourceImageId`,
   `width`, `height`, `inkHash`, `highlightText`; `pageExtractions` +
   `sourceText`, `annotationText`, `method`, `sourceHash`, `inkHash`.
2. **A2 – data migration** (`internal.migrations.pagesToV2`, idempotent, batched):
   v1 → v2 data, `background: "blank"`, A4 size, recompute `contentHash` /
   `inkHash` with the shared hash function, and move the matching extraction's
   hashes along so **no page is re-OCR'd** and the grounding gate still passes.
   Pages whose data lives in file storage are rewritten by an internal action.
   The client also upgrades v1 on load, as a safety net.
3. **A3 – cleanup:** drop `strokesHash` once nothing reads it.
4. **B1 – additive:** `groups`, `groupMembers`, `groupItems`, `groupCollections`,
   `reports`, `groupThreads`; `projects` + `snapshotOf` / `groupId` / `kind`
   (snapshots are hidden, read-only projects).

## Indexing (A)
- `contentHash` (everything) decides "is the AI's view current".
- `sourceHash` (PDF file SHA-256 + page index): PDF text is extracted once —
  from the pdf.js text layer at import (no AI call), or by vision OCR for
  scanned pages — and never redone when only the ink changes.
- `inkHash` (ink that gets OCR'd): handwriting is re-OCR'd only when it changes.
  Highlights on PDF pages are mapped to the underlying text-layer text, with no AI call.
- All indexing goes through a workpool (max 2 at a time, retry with backoff
  on rate limits) so large PDFs don't blow the free-tier quota.

## Groups (B)
- Publishing copies the project into a hidden snapshot project (pages and
  extractions copied; PDF files referenced, never duplicated). Forking copies
  a snapshot into the member's own project.
- Group RAG namespace `group:<groupId>` is built from snapshot extractions:
  embedding calls only, no vision calls. Members' forks are never indexed there.
- `requireGroupRole(ctx, groupId, minRole)` guards every group function.
