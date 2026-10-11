"use client";

import { useEffect, useState } from "react";
import { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { Check, Loader2, CircleAlert, RefreshCw, ScanText, X } from "lucide-react";
import { Markdown } from "./Markdown";

type Status = FunctionReturnType<typeof api.indexing.status>;

const STUCK_AFTER_MS = 3 * 60_000;

// Shows whether the AI has read the latest version of the page.
export function IndexStatus({
  status,
  onIndexNow,
}: {
  status: Status | undefined;
  onIndexNow: () => void;
}) {
  const [showText, setShowText] = useState(false);
  // a run that died (deploy, timeout) would otherwise read "Reading…" forever
  const [stuckFor, setStuckFor] = useState<number | null>(null);
  const requestedAt = status?.state === "indexing" ? status.requestedAt : null;
  useEffect(() => {
    if (!requestedAt) return;
    const wait = requestedAt + STUCK_AFTER_MS - Date.now();
    const id = setTimeout(() => setStuckFor(requestedAt), Math.max(0, wait));
    return () => clearTimeout(id);
  }, [requestedAt]);
  if (!status || status.state === "empty") return null;
  const state =
    status.state === "indexing" && requestedAt !== null && stuckFor === requestedAt
      ? "stuck"
      : status.state;

  const chip = {
    indexed: {
      icon: <Check size={12} />,
      label: "AI is up to date",
      cls: "text-emerald-700 bg-emerald-50 border-emerald-200",
    },
    indexing: {
      icon: <Loader2 size={12} className="animate-spin" />,
      label: "Reading page…",
      cls: "text-blue-700 bg-blue-50 border-blue-200",
    },
    stale: {
      icon: <RefreshCw size={12} />,
      label: "Not read yet",
      cls: "text-amber-700 bg-amber-50 border-amber-200",
    },
    failed: {
      icon: <CircleAlert size={12} />,
      label: "Reading failed",
      cls: "text-red-700 bg-red-50 border-red-200",
    },
    stuck: {
      icon: <CircleAlert size={12} />,
      label: "Reading is taking too long",
      cls: "text-amber-700 bg-amber-50 border-amber-200",
    },
  }[state];

  return (
    <div className="flex items-center gap-1.5 text-xs">
      <span
        className={`flex items-center gap-1 rounded-full border px-2 py-1 ${chip.cls}`}
        title={status.error ?? undefined}
      >
        {chip.icon} {chip.label}
      </span>
      {(state === "stale" || state === "failed" || state === "stuck") && (
        <button
          onClick={onIndexNow}
          className="rounded-full border border-zinc-300 bg-white px-2 py-1 hover:bg-zinc-100"
        >
          {state === "stale" ? "Index now" : "Retry"}
        </button>
      )}
      {status.text !== null && (
        <button
          onClick={() => setShowText(true)}
          className="flex items-center gap-1 rounded-full border border-zinc-300 bg-white px-2 py-1 hover:bg-zinc-100"
          title="See exactly what the AI read from this page"
        >
          <ScanText size={12} /> View extracted text
        </button>
      )}

      {showText && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onPointerDown={(e) => e.target === e.currentTarget && setShowText(false)}
        >
          <div className="bg-white rounded-xl shadow-lg max-w-2xl w-full max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-3 border-b border-zinc-200">
              <div>
                <h3 className="font-semibold text-zinc-900 text-sm">What the AI read</h3>
                {status.topics.length > 0 && (
                  <div className="flex gap-1 mt-1 flex-wrap">
                    {status.topics.map((t) => (
                      <span key={t} className="text-[11px] rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-600">
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <button onClick={() => setShowText(false)} aria-label="Close" className="text-zinc-400 hover:text-zinc-900">
                <X size={18} />
              </button>
            </div>
            <div className="overflow-y-auto px-5 py-4 text-sm flex flex-col gap-5">
              {status.sourceText !== null && (
                <section>
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-2">
                    From the PDF ·{" "}
                    {status.method === "vision" ? "read by AI (scanned page)" : "text layer (no AI)"}
                  </h4>
                  {status.sourceText.trim() ? (
                    <Markdown>{status.sourceText}</Markdown>
                  ) : (
                    <p className="text-zinc-400">No text on this PDF page.</p>
                  )}
                </section>
              )}
              <section>
                {status.sourceText !== null && (
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-2">
                    Your annotations
                  </h4>
                )}
                {(status.sourceText !== null ? status.annotationText : status.text)?.trim() ? (
                  <Markdown>
                    {(status.sourceText !== null ? status.annotationText : status.text) ?? ""}
                  </Markdown>
                ) : (
                  <p className="text-zinc-400">
                    {status.sourceText !== null ? "No annotations yet." : "Nothing readable on this page."}
                  </p>
                )}
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
