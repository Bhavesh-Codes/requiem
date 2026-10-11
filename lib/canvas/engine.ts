import { getStroke } from "perfect-freehand";
import {
  PageData,
  PageMeta,
  Stroke,
  TextBox,
  REF_W,
  pageHeightUnits,
} from "../types";
import { ocrStrokes } from "@/convex/lib/pageData";
import { renderPdfPageCached, type TextRun } from "../pdf/pdf";

// Everything here draws in page-width units (page width = REF_W); callers
// scale the context to pixels.

export function strokeOutline(stroke: Stroke): number[][] {
  return getStroke(stroke.points, {
    size: stroke.size,
    thinning: stroke.tool === "highlighter" ? 0 : 0.55,
    smoothing: 0.6,
    streamline: 0.4,
    simulatePressure: stroke.points.every((p) => p[2] === 0.5),
  });
}

export function outlineToPath(outline: number[][]): Path2D {
  const path = new Path2D();
  if (outline.length === 0) return path;
  path.moveTo(outline[0][0], outline[0][1]);
  for (let i = 1; i < outline.length; i++) {
    const [x0, y0] = outline[i - 1];
    const [x1, y1] = outline[i];
    path.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  path.closePath();
  return path;
}

export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  ctx.save();
  ctx.fillStyle = stroke.color;
  if (stroke.tool === "highlighter") {
    ctx.globalAlpha = 0.35;
    ctx.globalCompositeOperation = "multiply";
  }
  ctx.fill(outlineToPath(strokeOutline(stroke)));
  ctx.restore();
}

export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  for (const raw of text.split("\n")) {
    let line = "";
    for (const word of raw.split(" ")) {
      const test = line ? line + " " + word : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = test;
      }
    }
    lines.push(line);
  }
  return lines;
}

// Text box padding in page units; the DOM overlay uses the same value.
export const TEXT_PAD = 5;

export function drawTextBox(ctx: CanvasRenderingContext2D, t: TextBox) {
  ctx.save();
  ctx.fillStyle = t.color;
  ctx.font = `${t.fontSize}px Arial, sans-serif`;
  ctx.textBaseline = "top";
  const lines = wrapText(ctx, t.content, t.w - TEXT_PAD * 2);
  lines.forEach((line, i) => {
    ctx.fillText(line, t.x + TEXT_PAD, t.y + TEXT_PAD + i * t.fontSize * 1.3);
  });
  ctx.restore();
}

export function drawInk(ctx: CanvasRenderingContext2D, data: PageData) {
  for (const s of data.strokes) drawStroke(ctx, s);
  for (const t of data.texts) drawTextBox(ctx, t);
}

// Ruled / grid / dotted paper, in page units.
export function drawTemplate(
  ctx: CanvasRenderingContext2D,
  template: PageMeta["template"],
  heightUnits: number,
) {
  if (!template) return;
  ctx.save();
  if (template === "ruled") {
    ctx.strokeStyle = "#c7d7ee";
    ctx.lineWidth = 1;
    for (let y = 110; y < heightUnits - 40; y += 34) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(REF_W, y);
      ctx.stroke();
    }
    ctx.strokeStyle = "#f2b8b8";
    ctx.beginPath();
    ctx.moveTo(90, 0);
    ctx.lineTo(90, heightUnits);
    ctx.stroke();
  } else if (template === "grid") {
    ctx.strokeStyle = "#e1e7ef";
    ctx.lineWidth = 1;
    for (let x = 25; x < REF_W; x += 25) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, heightUnits);
      ctx.stroke();
    }
    for (let y = 25; y < heightUnits; y += 25) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(REF_W, y);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = "#c9d1dc";
    for (let x = 25; x < REF_W; x += 25) {
      for (let y = 25; y < heightUnits; y += 25) {
        ctx.beginPath();
        ctx.arc(x, y, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

// Draws the background layer (white + template, or the PDF page) at
// `pxPerPt` pixels per PDF point onto a canvas sized to the page.
export async function drawBackground(
  canvas: HTMLCanvasElement,
  meta: PageMeta,
  pxPerPt: number,
) {
  const w = Math.max(1, Math.round(meta.width * pxPerPt));
  const h = Math.max(1, Math.round(meta.height * pxPerPt));
  let pdf: HTMLCanvasElement | null = null;
  if (meta.background === "pdf" && meta.sourceUrl) {
    pdf = await renderPdfPageCached(meta.sourceUrl, meta.sourcePageIndex ?? 0, pxPerPt);
  }
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  if (pdf) {
    ctx.drawImage(pdf, 0, 0, w, h);
  } else {
    const units = w / REF_W;
    ctx.save();
    ctx.scale(units, units);
    drawTemplate(ctx, meta.template, pageHeightUnits(meta.width, meta.height));
    ctx.restore();
  }
}

// Background + ink, for thumbnails and PDF export. Each page keeps its size.
export async function renderFullPage(
  meta: PageMeta,
  data: PageData,
  pxPerPt: number,
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  await drawBackground(canvas, meta, pxPerPt);
  const ctx = canvas.getContext("2d")!;
  const units = canvas.width / REF_W;
  ctx.scale(units, units);
  drawInk(ctx, data);
  return canvas;
}

export async function renderPageToBlob(
  meta: PageMeta,
  data: PageData,
  pxPerPt: number,
): Promise<Blob | null> {
  const canvas = await renderFullPage(meta, data, pxPerPt);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

// Ink-only render for OCR: white background, cropped to the ink, ~1500 px
// wide. Typed text and the PDF background are left out (indexed directly);
// on PDF pages highlights are left out too (resolved via the text layer).
export function renderInkForOcr(
  data: PageData,
  meta: PageMeta,
): Promise<Blob | null> {
  const strokes = ocrStrokes(data, meta.background);
  if (strokes.length === 0) return Promise.resolve(null);
  const heightUnits = pageHeightUnits(meta.width, meta.height);
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const s of strokes) {
    const b = strokeBounds(s);
    minX = Math.min(minX, b.minX - s.size);
    minY = Math.min(minY, b.minY - s.size);
    maxX = Math.max(maxX, b.maxX + s.size);
    maxY = Math.max(maxY, b.maxY + s.size);
  }
  const pad = 28;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(REF_W, maxX + pad);
  maxY = Math.min(heightUnits, maxY + pad);
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  const scale = Math.min(1500 / w, 2.5);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.translate(-minX, -minY);
  for (const s of strokes) drawStroke(ctx, s);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

// PDF text under highlighter strokes, in reading order. No AI call.
export function highlightedText(data: PageData, runs: TextRun[]): string {
  const marks = data.strokes.filter((s) => s.tool === "highlighter");
  if (marks.length === 0 || runs.length === 0) return "";
  const picked = new Set<number>();
  for (const s of marks) {
    const b = strokeBounds(s);
    const half = s.size / 2;
    runs.forEach((r, i) => {
      const cy = r.y + r.h / 2;
      const overlapX =
        Math.min(r.x + r.w, b.maxX + half) - Math.max(r.x, b.minX - half);
      if (cy >= b.minY - half && cy <= b.maxY + half && overlapX > r.w * 0.3) {
        picked.add(i);
      }
    });
  }
  return [...picked]
    .sort((a, b) => a - b)
    .map((i) => runs[i].str.trim())
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

// distance from a point to a segment
function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

// Does a point (in page units) hit this stroke (for the stroke eraser)?
export function hitStroke(
  stroke: Stroke,
  x: number,
  y: number,
  radius: number,
): boolean {
  const r = radius + stroke.size / 2;
  const pts = stroke.points;
  if (pts.length === 1) return Math.hypot(pts[0][0] - x, pts[0][1] - y) <= r;
  for (let i = 1; i < pts.length; i++) {
    if (
      distToSegment(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <=
      r
    ) {
      return true;
    }
  }
  return false;
}

export function strokeBounds(stroke: Stroke) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const [x, y] of stroke.points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

// Reduce stroke points before saving (radial distance simplification),
// rounding to 0.01 page units to keep documents small.
export function simplifyPoints(
  points: [number, number, number][],
  tolerance = 1.4,
): [number, number, number][] {
  const r = (n: number) => Math.round(n * 100) / 100;
  const rp = (p: [number, number, number]): [number, number, number] => [
    r(p[0]),
    r(p[1]),
    Math.round(p[2] * 100) / 100,
  ];
  if (points.length <= 2) return points.map(rp);
  const out: [number, number, number][] = [rp(points[0])];
  let last = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= tolerance) {
      out.push(rp(p));
      last = p;
    }
  }
  out.push(rp(points[points.length - 1]));
  return out;
}
