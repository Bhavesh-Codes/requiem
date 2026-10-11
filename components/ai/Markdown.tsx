"use client";

import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

const CITATION = /\[Page (\d+)\]/g;

// Renders AI output: markdown + LaTeX, with [Page N] citations as chips.
export function Markdown({
  children,
  onCitation,
}: {
  children: string;
  onCitation?: (pageNumber: number) => void;
}) {
  const source = onCitation
    ? children.replace(CITATION, (_, n) => `[Page ${n}](#cite-${n})`)
    : children;
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          a: ({ href, children }) => {
            const match = href?.match(/^#cite-(\d+)$/);
            if (match && onCitation) {
              const n = Number(match[1]);
              return (
                <button
                  type="button"
                  onClick={() => onCitation(n)}
                  className="inline-flex items-center rounded-full bg-blue-50 border border-blue-200 px-1.5 py-0 text-[11px] font-medium text-blue-700 hover:bg-blue-100 align-baseline mx-0.5"
                  title={`Go to page ${n}`}
                >
                  Page {n}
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
