// Browser-only pdf.js helpers. pdf.js is loaded lazily so pages without
// PDFs never download it.
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { REF_W } from "@/lib/types";

type PdfJs = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfJs> | null = null;

function loadPdfJs(): Promise<PdfJs> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((pdfjs) => {
      // copied from node_modules by scripts/copy-pdf-worker.mjs
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

const docCache = new Map<string, Promise<PDFDocumentProxy>>();

// One loaded document per file URL, shared by every page that uses it.
export function loadPdf(url: string): Promise<PDFDocumentProxy> {
  let doc = docCache.get(url);
  if (!doc) {
    doc = loadPdfJs().then((pdfjs) => pdfjs.getDocument({ url }).promise);
    doc.catch(() => docCache.delete(url));
    docCache.set(url, doc);
  }
  return doc;
}

export async function loadPdfFromBytes(data: ArrayBuffer) {
  const pdfjs = await loadPdfJs();
  // pdf.js takes ownership of the buffer, so give it a copy
  return pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) }).promise;
}

// Size in PDF points, with the page's rotation applied.
export function pageSize(page: PDFPageProxy) {
  const vp = page.getViewport({ scale: 1 });
  return { width: vp.width, height: vp.height };
}

// Draws one PDF page onto `canvas`, `pxPerPt` pixels per PDF point.
export async function renderPdfPage(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  pxPerPt: number,
) {
  const viewport = page.getViewport({ scale: pxPerPt });
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // "print" renders without requestAnimationFrame, so renders (and exports)
  // keep going in a background tab; we always draw to offscreen canvases
  await page.render({ canvas, canvasContext: ctx, viewport, intent: "print" })
    .promise;
}

// Rendered backgrounds, so switching pages or re-rendering ink is instant.
const renderCache = new Map<string, Promise<HTMLCanvasElement>>();
const RENDER_CACHE_MAX = 16;

export function renderPdfPageCached(
  url: string,
  pageIndex: number,
  pxPerPt: number,
): Promise<HTMLCanvasElement> {
  const key = `${url}#${pageIndex}@${pxPerPt.toFixed(3)}`;
  let hit = renderCache.get(key);
  if (hit) {
    renderCache.delete(key);
    renderCache.set(key, hit); // most recently used last
    return hit;
  }
  hit = (async () => {
    const doc = await loadPdf(url);
    const page = await doc.getPage(pageIndex + 1);
    const canvas = document.createElement("canvas");
    await renderPdfPage(page, canvas, pxPerPt);
    return canvas;
  })();
  hit.catch(() => renderCache.delete(key));
  renderCache.set(key, hit);
  while (renderCache.size > RENDER_CACHE_MAX) {
    renderCache.delete(renderCache.keys().next().value!);
  }
  return hit;
}

export interface TextRun {
  str: string;
  // bounding box in page-width units (page width = REF_W)
  x: number;
  y: number;
  w: number;
  h: number;
}

// Text items with positions, for mapping highlights to the text under them.
export async function pageTextRuns(page: PDFPageProxy): Promise<TextRun[]> {
  const pdfjs = await loadPdfJs();
  const viewport = page.getViewport({ scale: 1 });
  const k = REF_W / viewport.width;
  const content = await page.getTextContent();
  const runs: TextRun[] = [];
  for (const item of content.items) {
    if (!("str" in item) || !item.str.trim()) continue;
    const tx = pdfjs.Util.transform(viewport.transform, item.transform);
    const fontHeight = Math.hypot(tx[2], tx[3]);
    runs.push({
      str: item.str,
      x: tx[4] * k,
      y: (tx[5] - fontHeight) * k,
      w: item.width * k,
      h: fontHeight * k,
    });
  }
  return runs;
}

// Plain text of a page in reading order, from the PDF's text layer.
export async function pageText(page: PDFPageProxy): Promise<string> {
  const content = await page.getTextContent();
  let out = "";
  for (const item of content.items) {
    if (!("str" in item)) continue;
    out += item.str;
    out += item.hasEOL ? "\n" : item.str.endsWith(" ") ? "" : " ";
  }
  return out.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export async function sha256Hex(data: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
