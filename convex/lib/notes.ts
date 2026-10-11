// Pure helpers for feeding a project's extracted notes to the LLM.

export type NotePage = {
  pageId: string;
  number: number; // current position in the project, used for [Page N]
  title: string;
  sourceName: string | null;
  text: string;
};

// Groq's free tier allows ~8k tokens/minute on gpt-oss-120b, so one call
// gets at most ~14k characters of notes (~3.5k tokens) plus room for output.
export const MAX_NOTES_CHARS = 14_000;

export function formatNotes(pages: NotePage[]) {
  return pages
    .map(
      (p) =>
        `[Page ${p.number}] ${p.title}${p.sourceName ? ` (${p.sourceName})` : ""}\n${p.text.trim()}`,
    )
    .join("\n\n---\n\n");
}

// Groups pages into batches that each fit one call; a single oversized page
// is truncated rather than dropped.
export function batchPages(pages: NotePage[], maxChars = MAX_NOTES_CHARS) {
  const batches: NotePage[][] = [];
  let current: NotePage[] = [];
  let size = 0;
  for (const page of pages) {
    const p =
      page.text.length > maxChars ? { ...page, text: page.text.slice(0, maxChars) } : page;
    if (current.length && size + p.text.length > maxChars) {
      batches.push(current);
      current = [];
      size = 0;
    }
    current.push(p);
    size += p.text.length;
  }
  if (current.length) batches.push(current);
  return batches;
}

// Splits `total` across batches in proportion to their text length (≥1 each).
export function splitCount(total: number, batches: NotePage[][]) {
  const sizes = batches.map((b) => b.reduce((n, p) => n + p.text.length, 0));
  const sum = sizes.reduce((a, b) => a + b, 0) || 1;
  const counts = sizes.map((s) => Math.max(1, Math.floor((total * s) / sum)));
  let diff = total - counts.reduce((a, b) => a + b, 0);
  for (let i = 0; diff !== 0 && counts.length; i = (i + 1) % counts.length) {
    if (diff > 0) {
      counts[i]++;
      diff--;
    } else if (counts[i] > 1) {
      counts[i]--;
      diff++;
    }
  }
  return counts;
}

// Markdown (summaries) -> plain text for a canvas text box.
export function markdownToPlain(md: string) {
  return md
    .replace(/^#{1,6}\s*(.+)$/gm, (_, h: string) => h.toUpperCase())
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Rough height of a text box in page units (page width 1000): ~0.5em per
// character on average, 1.3 line height, plus padding. Errs on the tall side.
export function estimateTextHeight(text: string, width: number, fontSize: number) {
  const charsPerLine = Math.max(10, Math.floor((width - 10) / (fontSize * 0.5)));
  let lines = 0;
  for (const para of text.split("\n")) {
    lines += Math.max(1, Math.ceil(para.length / charsPerLine));
  }
  return Math.ceil(lines * fontSize * 1.3 + 14);
}

// Splits plain text into page-sized chunks on paragraph boundaries.
export function paginateText(
  text: string,
  width: number,
  fontSize: number,
  maxHeight: number,
) {
  const chunks: string[] = [];
  let current = "";
  for (const para of text.split("\n")) {
    const next = current ? `${current}\n${para}` : para;
    if (current && estimateTextHeight(next, width, fontSize) > maxHeight) {
      chunks.push(current);
      current = para;
    } else {
      current = next;
    }
  }
  if (current.trim()) chunks.push(current);
  return chunks;
}
