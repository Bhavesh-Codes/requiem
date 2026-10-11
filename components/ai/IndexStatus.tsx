"use client";

import { useEffect, useState } from "react";
import { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { Check, Loader2, CircleAlert, RefreshCw, ScanText } from "lucide-react";
import { Markdown } from "./Markdown";
import { Button, Dialog } from "@/components/ui/kit";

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
      cls: "bg-brand-pale-green text-black",
    },
    indexing: {
      icon: <Loader2 size={12} className="animate-spin" />,
      label: "Reading page…",
      cls: "bg-brand-pale-blue text-black",
    },
    stale: {
      icon: <RefreshCw size={12} />,
      label: "Not read yet",
      cls: "bg-brand-pale-orange text-black",
    },
    failed: {
      icon: <CircleAlert size={12} />,
      label: "Reading failed",
      cls: "bg-red-600 text-white",
    },
    stuck: {
      icon: <CircleAlert size={12} />,
      label: "Reading is taking too long",
      cls: "bg-brand-pale-orange text-black",
    },
  }[state];

  return (
    <div className="flex items-center gap-1.5 text-xs">
      <span
        className={`flex items-center gap-1 rounded-full px-3 py-1.5 font-bold ${chip.cls}`}
        title={status.error ?? undefined}
      >
        {chip.icon} {chip.label}
      </span>
      {(state === "stale" || state === "failed" || state === "stuck") && (
        <Button variant="outline" size="sm" onClick={onIndexNow}>
          {state === "stale" ? "Index now" : "Retry"}
        </Button>
      )}
      {status.text !== null && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowText(true)}
          title="See exactly what the AI read from this page"
        >
          <ScanText size={12} /> View extracted text
        </Button>
      )}

      {showText && (
        <Dialog
          title={
            <span className="flex flex-col gap-2">
              What the AI read
              {status.topics.length > 0 && (
                <span className="flex flex-wrap gap-1">
                  {status.topics.map((t) => (
                    <span key={t} className="rounded-full bg-brand-pale-pink px-2 py-0.5 font-sans text-[11px] font-semibold tracking-normal">
                      {t}
                    </span>
                  ))}
                </span>
              )}
            </span>
          }
          width="max-w-2xl"
          onClose={() => setShowText(false)}
        >
          <div className="flex flex-col gap-5 overflow-y-auto text-sm font-medium">
            {status.sourceText !== null && (
              <section>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-black/50">
                  From the PDF ·{" "}
                  {status.method === "vision" ? "read by AI (scanned page)" : "text layer (no AI)"}
                </h4>
                {status.sourceText.trim() ? (
                  <Markdown>{status.sourceText}</Markdown>
                ) : (
                  <p className="text-black/45">No text on this PDF page.</p>
                )}
              </section>
            )}
            <section>
              {status.sourceText !== null && (
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-black/50">
                  Your annotations
                </h4>
              )}
              {(status.sourceText !== null ? status.annotationText : status.text)?.trim() ? (
                <Markdown>
                  {(status.sourceText !== null ? status.annotationText : status.text) ?? ""}
                </Markdown>
              ) : (
                <p className="text-black/45">
                  {status.sourceText !== null ? "No annotations yet." : "Nothing readable on this page."}
                </p>
              )}
            </section>
          </div>
        </Dialog>
      )}
    </div>
  );
}
