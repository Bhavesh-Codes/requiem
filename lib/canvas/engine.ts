import { getStroke } from "perfect-freehand";
import { PageData, Stroke, TextBox, PAGE_W, PAGE_H } from "../types";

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

export function drawTextBox(ctx: CanvasRenderingContext2D, t: TextBox) {
  ctx.save();
  ctx.fillStyle = t.color;
  ctx.font = `${t.fontSize}px Arial, sans-serif`;
  ctx.textBaseline = "top";
  const lines = wrapText(ctx, t.content, t.w - 8);
  lines.forEach((line, i) => {
    ctx.fillText(line, t.x + 4, t.y + 4 + i * t.fontSize * 1.3);
  });
  ctx.restore();
}

// Render a full page (strokes + texts) onto a canvas at `scale`.
export function renderPage(
  canvas: HTMLCanvasElement,
  data: PageData,
  scale: number,
  background: string | null = "#ffffff",
) {
  canvas.width = Math.round(PAGE_W * scale);
  canvas.height = Math.round(PAGE_H * scale);
  const ctx = canvas.getContext("2d")!;
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.scale(scale, scale);
  for (const s of data.strokes) drawStroke(ctx, s);
  for (const t of data.texts) drawTextBox(ctx, t);
}

export function renderPageToBlob(
  data: PageData,
  scale: number,
): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  renderPage(canvas, data, scale);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

// Handwriting-only render for OCR: white background, cropped to the ink,
// ~1500 px wide. Typed text is left out because it's indexed directly.
export function renderStrokesForOcr(data: PageData): Promise<Blob | null> {
  if (data.strokes.length === 0) return Promise.resolve(null);
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const s of data.strokes) {
    const b = strokeBounds(s);
    minX = Math.min(minX, b.minX - s.size);
    minY = Math.min(minY, b.minY - s.size);
    maxX = Math.max(maxX, b.maxX + s.size);
    maxY = Math.max(maxY, b.maxY + s.size);
  }
  const pad = 24;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(PAGE_W, maxX + pad);
  maxY = Math.min(PAGE_H, maxY + pad);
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
  for (const s of data.strokes) drawStroke(ctx, s);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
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

// Does a point (in page coords) hit this stroke (for the stroke eraser)?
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

// Reduce stroke points before saving (radial distance simplification).
export function simplifyPoints(
  points: [number, number, number][],
  tolerance = 1.2,
): [number, number, number][] {
  if (points.length <= 2) return points;
  const out: [number, number, number][] = [points[0]];
  let last = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= tolerance) {
      out.push(p);
      last = p;
    }
  }
  out.push(points[points.length - 1]);
  return out;
}
