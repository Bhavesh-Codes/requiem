import type { PageData } from "./types";

// Small, fast content hash (FNV-1a) for page change detection.
export function contentHash(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

export function hashPageData(data: unknown): string {
  return contentHash(JSON.stringify(data));
}

// Hashes are "" for an empty page / no handwriting, matching the server.
// strokesHash changes only with handwriting, so typed-text edits never
// trigger a Vision OCR call.
export function pageHashes(data: PageData) {
  const isEmpty = data.strokes.length === 0 && data.texts.length === 0;
  return {
    contentHash: isEmpty ? "" : hashPageData(data),
    strokesHash: data.strokes.length ? hashPageData(data.strokes) : "",
    typedText: data.texts
      .map((t) => t.content.trim())
      .filter(Boolean)
      .join("\n\n"),
  };
}
