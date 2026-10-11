// Pure helpers shared by Convex functions and the browser. No server imports.

// All page coordinates and sizes are in page-width units: the page is
// REF_W wide and REF_W * height / width tall, whatever its physical size or
// the zoom level. That keeps ink aligned on screen, in thumbnails and export.
export const REF_W = 1000;

// Physical sizes are PDF points (1/72 inch). Blank pages are A4.
export const A4 = { width: 595.28, height: 841.89 };

export interface Stroke {
  id: string;
  tool: "pen" | "highlighter";
  color: string;
  size: number;
  points: [number, number, number][]; // x, y, pressure
}

export interface TextBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  content: string;
  fontSize: number;
  color: string;
}

export interface PageData {
  v: 2;
  strokes: Stroke[];
  texts: TextBox[];
}

export type Background = "blank" | "pdf";
export type Template = "ruled" | "grid" | "dotted";

export function emptyPage(): PageData {
  return { v: 2, strokes: [], texts: [] };
}

export function pageHeightUnits(width: number, height: number) {
  return (REF_W * height) / width;
}

// v1 pages were drawn on an 840-unit-wide A4 canvas.
const V1_WIDTH = 840;

const round = (n: number) => Math.round(n * 100) / 100;

// Accepts any stored shape (v1, v2, missing) and returns v2 page data.
export function upgradePageData(raw: unknown): PageData {
  const d = (raw ?? {}) as {
    v?: number;
    strokes?: Stroke[];
    texts?: TextBox[];
  };
  if (d.v === 2) {
    return { v: 2, strokes: d.strokes ?? [], texts: d.texts ?? [] };
  }
  const k = REF_W / V1_WIDTH;
  return {
    v: 2,
    strokes: (d.strokes ?? []).map((s) => ({
      ...s,
      size: round(s.size * k),
      points: s.points.map(
        ([x, y, p]) => [round(x * k), round(y * k), p] as [number, number, number],
      ),
    })),
    texts: (d.texts ?? []).map((t) => ({
      ...t,
      x: round(t.x * k),
      y: round(t.y * k),
      w: round(t.w * k),
      h: round(t.h * k),
      fontSize: round(t.fontSize * k),
    })),
  };
}

// --- hashing ----------------------------------------------------------------

// Small, fast content hash (FNV-1a).
export function contentHash(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

// Key order isn't preserved through a Convex round trip, so hash a
// canonical form: identical content must hash the same before and after.
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .sort()
      .filter((k) => obj[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function hashValue(value: unknown): string {
  return contentHash(stableStringify(value));
}

// Strokes that get OCR'd. On PDF pages highlights are resolved against the
// PDF text layer instead, so only pen ink is sent to the vision model.
export function ocrStrokes(data: PageData, background: Background) {
  return background === "pdf"
    ? data.strokes.filter((s) => s.tool === "pen")
    : data.strokes;
}

// contentHash: is the AI's view current? ("" for an empty blank page)
// inkHash: changes only when OCR'd ink changes ("" when there is none)
export function pageHashes(
  data: PageData,
  background: Background = "blank",
  sourceHash?: string,
) {
  const isEmpty =
    data.strokes.length === 0 && data.texts.length === 0 && !sourceHash;
  const ink = ocrStrokes(data, background);
  return {
    contentHash: isEmpty
      ? ""
      : hashValue({ s: sourceHash ?? null, strokes: data.strokes, texts: data.texts }),
    inkHash: ink.length ? hashValue(ink) : "",
    typedText: data.texts
      .map((t) => t.content.trim())
      .filter(Boolean)
      .join("\n\n"),
  };
}
