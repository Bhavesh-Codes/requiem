"use client";

import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

// Models vary the space (gpt-oss emits U+202F) and sometimes the brackets.
const SP = "[\\s\\u00a0\\u202f]";
const CITATION = new RegExp(`[\\[【]${SP}*Page${SP}*(\\d+)${SP}*[\\]】]`, "g");
// group library citations: [Page 3 · DBMS Notes]
const GROUP_CITATION = new RegExp(
  `[\\[【]${SP}*Page${SP}*(\\d+)${SP}*[·•|-]${SP}*([^\\]】]+?)${SP}*[\\]】]`,
  "g",
);

const chipClass =
  "inline-flex items-center rounded-full bg-blue-50 border border-blue-200 px-1.5 py-0 text-[11px] font-medium text-blue-700 hover:bg-blue-100 align-baseline mx-0.5";

// Renders AI output: markdown + LaTeX, with page citations as chips.
export function Markdown({
  children,
  onCitation,
  citationLabel = (n) => `Page ${n}`,
  onGroupCitation,
}: {
  children: string;
  onCitation?: (pageNumber: number) => void;
  citationLabel?: (pageNumber: number) => string;
  onGroupCitation?: (pageNumber: number, title: string) => void;
}) {
  // models also write LaTeX as \( … \) and \[ … \]; remark-math wants $ / $$
  let source = children
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => `$$${m}$$`)
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => `$${m}$`);
  if (onGroupCitation) {
    source = source.replace(
      GROUP_CITATION,
      (_, n, title) => `[Page ${n} · ${title}](#gcite-${n}-${encodeURIComponent(title)})`,
    );
  }
  if (onCitation) {
    source = source.replace(CITATION, (_, n) => `[Page ${n}](#cite-${n})`);
  }
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          a: ({ href, children }) => {
            const page = href?.match(/^#cite-(\d+)$/);
            if (page && onCitation) {
              const n = Number(page[1]);
              return (
                <button type="button" onClick={() => onCitation(n)} className={chipClass} title={`Go to page ${n}`}>
                  {citationLabel(n)}
                </button>
              );
            }
            const group = href?.match(/^#gcite-(\d+)-(.+)$/);
            if (group && onGroupCitation) {
              const n = Number(group[1]);
              const title = decodeURIComponent(group[2]);
              return (
                <button
                  type="button"
                  onClick={() => onGroupCitation(n, title)}
                  className={chipClass}
                  title={`Open ${title}, page ${n}`}
                >
                  Page {n} · {title}
                </button>
              );
            }
            return (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            );
          },
        }}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}
