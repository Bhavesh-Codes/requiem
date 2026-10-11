"use client";

import { useEffect, useRef, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Markdown } from "./Markdown";
import { FilePlus2, Loader2, Trash2, X } from "lucide-react";
import { toast } from "sonner";

function errText(err: unknown) {
  if (err && typeof err === "object" && "data" in err && typeof err.data === "string") return err.data;
  return "Couldn't generate the summary. Please try again.";
}

// Generates a page or project summary, saves it, and can insert it as a page.
export function SummaryDialog({
  projectId,
  scope,
  pageId,
  onCitation,
  citationLabel,
  onInserted,
  onClose,
}: {
  projectId: Id<"projects">;
  scope: "page" | "project";
  pageId: Id<"pages"> | null;
  onCitation: (n: number) => void;
  citationLabel: (n: number) => string;
  onInserted: (pageId: Id<"pages">) => void;
  onClose: () => void;
}) {
  const summarize = useAction(api.generate.summarize);
  const insert = useMutation(api.pages.createFromText);
  const remove = useMutation(api.generate.deleteSheet);
  const saved = useQuery(api.generate.listSheets, { projectId });
  const [current, setCurrent] = useState<{ title: string; content: string } | null>(null);
  const [busy, setBusy] = useState(true);

  // Generate once per open. The ref survives React's dev-mode double effect,
  // which would otherwise make (and save) two summaries.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    summarize({ projectId, scope, pageId: scope === "page" && pageId ? pageId : undefined })
      .then((r) => setCurrent(r))
      .catch((err) => toast.error(errText(err)))
      .finally(() => setBusy(false));
  }, [summarize, projectId, scope, pageId]);

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-xl shadow-lg w-full max-w-3xl max-h-[85vh] flex flex-col">
        <div className="flex items-center gap-2 px-5 py-3 border-b border-zinc-200">
          <h3 className="font-semibold text-zinc-900 text-sm flex-1 truncate">
            {current?.title ?? (scope === "page" ? "Summarising this page…" : "Summarising the whole notebook…")}
          </h3>
          {current && (
            <button
              onClick={async () => {
                const ids = await insert({
                  projectId,
                  afterPageId: pageId ?? undefined,
                  title: current.title.replace(/^Summary: /, "Summary · "),
                  markdown: current.content,
                });
                toast.success(ids.length > 1 ? `Inserted as ${ids.length} pages` : "Inserted as a new page");
                onInserted(ids[0]);
                onClose();
              }}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs hover:bg-zinc-50"
            >
              <FilePlus2 size={13} /> Insert as new page
            </button>
          )}
          <button onClick={onClose} aria-label="Close" className="text-zinc-400 hover:text-zinc-900"><X size={18} /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4 text-sm grid grid-cols-1 md:grid-cols-[1fr_200px] gap-5">
          <div>
            {busy ? (
              <div className="flex items-center gap-2 text-zinc-500"><Loader2 size={14} className="animate-spin" /> Reading your notes and writing a summary…</div>
            ) : current ? (
              <Markdown onCitation={onCitation} citationLabel={citationLabel}>{current.content}</Markdown>
            ) : (
              <p className="text-zinc-500">No summary yet.</p>
            )}
          </div>
          <aside className="border-t md:border-t-0 md:border-l border-zinc-200 md:pl-4 pt-3 md:pt-0">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-2">Saved summaries</h4>
            {(saved ?? []).length === 0 && <p className="text-xs text-zinc-400">None yet.</p>}
            <ul className="flex flex-col gap-1">
              {(saved ?? []).map((s) => (
                <li key={s._id} className="group flex items-start gap-1">
                  <button onClick={() => setCurrent({ title: s.title, content: s.content })} className="flex-1 text-left text-xs text-zinc-700 hover:text-zinc-900 hover:underline">
                    {s.title}
                    <span className="block text-[10px] text-zinc-400">{new Date(s.createdAt).toLocaleString()}</span>
                  </button>
                  <button onClick={() => void remove({ sheetId: s._id })} className="opacity-0 group-hover:opacity-100 text-zinc-300 hover:text-red-600" aria-label="Delete summary"><Trash2 size={12} /></button>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      </div>
    </div>
  );
}
