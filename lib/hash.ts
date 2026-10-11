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
