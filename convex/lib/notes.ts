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

// Helper to format tables in markdown to neat plain text
function formatMarkdownTables(text: string): string {
  const lines = text.split("\n");
  const result: string[] = [];
  let tableRows: string[][] = [];

  const flushTable = () => {
    if (tableRows.length === 0) return;
    const colCount = Math.max(...tableRows.map((r) => r.length));
    const colWidths = new Array(colCount).fill(0);
    for (const row of tableRows) {
      for (let c = 0; c < row.length; c++) {
        colWidths[c] = Math.max(colWidths[c], (row[c] ?? "").length);
      }
    }
    for (let r = 0; r < tableRows.length; r++) {
      const row = tableRows[r];
      const formattedRow = row
        .map((cell, c) => (cell ?? "").padEnd(colWidths[c]))
        .join("  |  ");
      result.push(formattedRow);
      if (r === 0 && tableRows.length > 1) {
        const divider = colWidths.map((w) => "─".repeat(Math.max(w, 3))).join("──┼──");
        result.push(divider);
      }
    }
    result.push("");
    tableRows = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      if (/^\|[\s:?-]+\|$/.test(trimmed) || trimmed.replace(/[\s|:-]/g, "") === "") {
        continue;
      }
      const cells = trimmed
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim());
      tableRows.push(cells);
    } else {
      if (tableRows.length > 0) {
        flushTable();
      }
      result.push(line);
    }
  }
  if (tableRows.length > 0) flushTable();
  return result.join("\n");
}

// Markdown (summaries) -> human-readable plain text formatted for canvas pages.
export function markdownToPlain(md: string) {
  let text = md;

  // 1. Unescape backslashes before quotes, backticks, brackets, math
  text = text
    .replace(/\\`([^`]+?)\\`/g, "'$1'")
    .replace(/\\`/g, "'")
    .replace(/\\(\$|\{|\}|\[|\]|\_|\*|\#|\+)/g, "$1");

  // 2. Multi-line code blocks: indent them nicely
  text = text.replace(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/g, (_, code: string) => {
    return (
      code
        .trim()
        .split("\n")
        .map((l) => "    " + l)
        .join("\n") + "\n"
    );
  });

  // 3. Inline code: turn `foo` into 'foo'
  text = text.replace(/`([^`\n]+)`/g, "'$1'");

  // 4. Markdown links: [Title](url) -> Title
  text = text.replace(/\[([^\]]+)\]\(#[^\)]+\)/g, "$1");
  text = text.replace(/\[([^\]]+)\]\([^\)]+\)/g, "$1");

  // 5. Clean up citations:
  // e.g. [Page 3 · DBMS Notes] -> (Page 3 · DBMS Notes)
  // [Page 3] -> (Page 3)
  text = text.replace(/\[\s*Page\s*(\d+)\s*[·•|-]\s*([^\]]+?)\s*\]/gi, "(Page $1 · $2)");
  text = text.replace(/\[\s*Page\s*(\d+)\s*\]/gi, "(Page $1)");
  text = text.replace(/【\s*Page\s*(\d+)\s*】/gi, "(Page $1)");

  // 6. LaTeX math formatting
  text = text
    .replace(/\\\[([\s\S]+?)\\\]/g, "$1")
    .replace(/\\\(([\s\S]+?)\\\)/g, "$1")
    .replace(/\$\$([\s\S]+?)\$\$/g, "$1")
    .replace(/(?<!\\|\$)\$(?!\{)([^\s\$][^\$\n]*?[^\s\$]|[a-zA-Z0-9])\$(?!\$)/g, "$1")
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1 / $2)")
    .replace(/\\sqrt\{([^{}]+)\}/g, "√($1)")
    .replace(/\\times/g, "×")
    .replace(/\\cdot/g, "·")
    .replace(/\\pm/g, "±")
    .replace(/\\approx/g, "≈")
    .replace(/\\(?:leq|le)\b/g, "≤")
    .replace(/\\(?:geq|ge)\b/g, "≥")
    .replace(/\\(?:neq|ne)\b/g, "≠")
    .replace(/\\infty\b/g, "∞")
    .replace(/\\in\b/g, "∈")
    .replace(/\\(?:rightarrow|to)\b/g, "→")
    .replace(/\\Rightarrow\b/g, "⇒")
    .replace(/\\sum\b/g, "∑")
    .replace(/\\int\b/g, "∫")
    .replace(/\\alpha\b/g, "α")
    .replace(/\\beta\b/g, "β")
    .replace(/\\gamma\b/g, "γ")
    .replace(/\\theta\b/g, "θ")
    .replace(/\\lambda\b/g, "λ")
    .replace(/\\mu\b/g, "μ")
    .replace(/\\pi\b/g, "π")
    .replace(/\\sigma\b/g, "σ")
    .replace(/\\omega\b/g, "ω")
    .replace(/\\Delta\b/g, "Δ")
    .replace(/\^2\b/g, "²")
    .replace(/\^3\b/g, "³")
    .replace(/\^n\b/g, "ⁿ")
    .replace(/\^0\b/g, "⁰")
    .replace(/\^1\b/g, "¹");

  // 7. Format markdown tables into aligned text with dividers
  text = formatMarkdownTables(text);

  // 8. Headers formatting with clean dividers and spacing
  text = text.replace(/^#\s+(.+)$/gm, "\n\n─── $1 ───\n\n");
  text = text.replace(/^##\s+(.+)$/gm, "\n\n─── $1 ───\n\n");
  text = text.replace(/^###+\s+(.+)$/gm, "\n\n◆ $1\n\n");

  // 9. Bold & Italic & Strikethrough
  text = text
    .replace(/\*\*\*(.+?)\*\*\*/g, "$1")
    .replace(/___(.+?)___/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/_([^_\n]+)_/g, "$1")
    .replace(/~~(.+?)~~/g, "$1");

  // 10. Horizontal rules
  text = text.replace(/^[-*_]{3,}\s*$/gm, "────────────────────────────────────────");

  // 11. Lists & bullets
  text = text.replace(/^[ \t]{2,}[-*+]\s+/gm, "    ◦ ");
  text = text.replace(/^[ \t]*[-*+]\s+/gm, "• ");
  text = text.replace(/^([ \t]*\d+)\.\s*/gm, "$1. ");

  // 12. Normalize multiple blank lines and spacing
  text = text
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text;
}

// Rough height of a text box in page units (page width 1000): ~0.5em per
// character on average, 1.3 line height, plus padding. Errs on the tall side.
export function estimateTextHeight(text: string, width: number, fontSize: number) {
  const charsPerLine = Math.max(10, Math.floor((width - 20) / (fontSize * 0.52)));
  let lines = 0;
  for (const para of text.split("\n")) {
    if (!para.trim()) {
      lines += 0.7;
    } else {
      lines += Math.max(1, Math.ceil(para.length / charsPerLine));
    }
  }
  return Math.ceil(lines * fontSize * 1.35 + 28);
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
      chunks.push(current.trim());
      current = para;
    } else {
      current = next;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.length ? chunks : [text];
}
