"use client";

import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import remarkGfm from "remark-gfm";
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
  "inline-flex items-center rounded-full bg-black px-2 py-0 text-[11px] font-bold text-white transition-colors hover:bg-brand-violet align-baseline mx-0.5";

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
        remarkPlugins={[remarkMath, remarkGfm]}
        rehypePlugins={[rehypeKatex]}
        components={{
          table: ({ children }) => (
            <div className="my-3 w-full overflow-x-auto rounded-lg border-2 border-black bg-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]">
              <table className="w-full min-w-full border-collapse text-left text-xs">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b-2 border-black bg-brand-pale-yellow text-black">
              {children}
            </thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-black/10 text-neutral-800">
              {children}
            </tbody>
          ),
          tr: ({ children }) => (
            <tr className="transition-colors hover:bg-neutral-50/80">
              {children}
            </tr>
          ),
          th: ({ children }) => (
            <th className="border-r border-black/20 px-3 py-2 font-bold uppercase tracking-wider text-black last:border-r-0">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-r border-black/10 px-3 py-2 align-top text-black/90 last:border-r-0">
              {children}
            </td>
          ),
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
