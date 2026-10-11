import { generateNKeysBetween } from "fractional-indexing";
import type { Id } from "@/convex/_generated/dataModel";
import {
  loadPdfFromBytes,
  pageSize,
  pageText,
  renderPdfPage,
  sha256Hex,
} from "./pdf";

export const MAX_PDF_BYTES = 25 * 1024 * 1024;
export const MAX_PDF_PAGES = 100;
// a page with fewer non-space characters than this is treated as scanned
const MIN_TEXT_CHARS = 25;

export type PdfUpload = {
  name: string;
  storageId: Id<"_storage">;
  sha256: string;
  orders: string[];
  pages: { width: number; height: number; text: string | null }[];
};

// Where the pages go: a notebook (`sources.importPdf`) or a group library
// (`groupItems.uploadPdf`); the caller binds the destination.
type Deps<R extends { pageIds: Id<"pages">[]; needImages: number[] }> = {
  generateUploadUrl: () => Promise<string>;
  findReusable: (sha256: string) => Promise<Id<"_storage"> | null>;
  importPdf: (args: PdfUpload) => Promise<R>;
  setScannedImage: (
    result: R,
    args: { pageId: Id<"pages">; imageId: Id<"_storage"> },
  ) => Promise<null | void>;
};

async function upload(url: string, blob: Blob) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": blob.type },
    body: blob,
  });
  if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
  return ((await res.json()) as { storageId: Id<"_storage"> }).storageId;
}

// Validates, reads page sizes + text layer locally, uploads the file once,
// creates one page per PDF page, then renders scanned pages for OCR.
export async function importPdfFile<R extends { pageIds: Id<"pages">[]; needImages: number[] }>(
  file: File,
  // insert between these fractional-index keys (null = start / end)
  after: string | null,
  before: string | null,
  deps: Deps<R>,
  onProgress: (message: string) => void,
) {
  if (file.type && file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) {
    throw new Error("Only PDF files can be imported.");
  }
  if (file.size > MAX_PDF_BYTES) throw new Error("PDFs can be at most 25 MB.");

  onProgress("Reading PDF…");
  const bytes = await file.arrayBuffer();
  const doc = await loadPdfFromBytes(bytes);
  if (doc.numPages > MAX_PDF_PAGES) {
    throw new Error(`This PDF has ${doc.numPages} pages; the limit is ${MAX_PDF_PAGES}.`);
  }

  const pages: { width: number; height: number; text: string | null }[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    onProgress(`Reading page ${i}/${doc.numPages}…`);
    const page = await doc.getPage(i);
    const text = await pageText(page);
    pages.push({
      ...pageSize(page),
      text: text.replace(/\s/g, "").length >= MIN_TEXT_CHARS ? text : null,
    });
  }

  const sha256 = await sha256Hex(bytes);
  let storageId = await deps.findReusable(sha256);
  if (!storageId) {
    onProgress("Uploading PDF…");
    storageId = await upload(
      await deps.generateUploadUrl(),
      new Blob([bytes], { type: "application/pdf" }),
    );
  }

  onProgress("Creating pages…");
  const result = await deps.importPdf({
    name: file.name,
    storageId,
    sha256,
    orders: generateNKeysBetween(after, before, pages.length),
    pages,
  });
  const { pageIds, needImages } = result;

  // Scanned pages have no text layer: render them for vision OCR.
  for (let n = 0; n < needImages.length; n++) {
    const i = needImages[n];
    onProgress(`Preparing scanned page ${n + 1}/${needImages.length}…`);
    const page = await doc.getPage(i + 1);
    const canvas = document.createElement("canvas");
    await renderPdfPage(page, canvas, Math.min(2.5, 1500 / pages[i].width));
    const blob = await new Promise<Blob | null>((r) =>
      canvas.toBlob(r, "image/jpeg", 0.85),
    );
    if (!blob) continue;
    const imageId = await upload(await deps.generateUploadUrl(), blob);
    await deps.setScannedImage(result, { pageId: pageIds[i], imageId });
  }
  await doc.cleanup();
  return {
    ...result,
    pageCount: pages.length,
    scanned: needImages.length,
  };
}
