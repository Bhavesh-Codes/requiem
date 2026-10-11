"use client";

import { useState } from "react";
import { Doc } from "@/convex/_generated/dataModel";
import { Wand2, Check, X, Pencil, Loader2 } from "lucide-react";

export type RefineAction = "simplify" | "grammar" | "structure" | "improve" | "exam";

export const REFINE_LABELS: Record<RefineAction, string> = {
  simplify: "Simplify",
  grammar: "Fix grammar",
  structure: "Structure into points",
  improve: "Improve",
  exam: "Make exam-ready",
};

// Shown while something is selected with the Select tool.
export function RefineBar({
  busy,
  onRefine,
}: {
  busy: RefineAction | null;
  onRefine: (action: RefineAction) => void;
}) {
  return (
    <div className="flex items-center gap-1 rounded-xl border border-violet-200 bg-violet-50 px-2 py-1 text-xs" role="toolbar" aria-label="Refine selection">
      <Wand2 size={13} className="text-violet-600" />
      <span className="text-violet-800 font-medium mr-1">Refine selection:</span>
      {(Object.keys(REFINE_LABELS) as RefineAction[]).map((a) => (
        <button
          key={a}
          disabled={busy !== null}
          onClick={() => onRefine(a)}
          className="flex items-center gap-1 rounded-md px-2 py-1 text-violet-800 hover:bg-violet-100 disabled:opacity-50"
        >
          {busy === a && <Loader2 size={12} className="animate-spin" />}
          {REFINE_LABELS[a]}
        </button>
      ))}
    </div>
  );
}

// Original next to the proposed version; nothing changes before Accept.
function SuggestionCard({
  s,
  onAccept,
  onReject,
}: {
  s: Doc<"suggestions">;
  onAccept: (finalText: string) => void;
  onReject: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(s.proposed);
  return (
    <div data-testid="suggestion-card" className="w-[340px] rounded-xl border border-violet-200 bg-white shadow-lg text-sm">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-zinc-100">
        <Wand2 size={13} className="text-violet-600" />
        <span className="font-medium text-zinc-800 flex-1">
          {REFINE_LABELS[s.action as RefineAction] ?? s.action}
          <span className="text-zinc-400 font-normal"> · {s.targetKind === "ink" ? "handwriting" : "text box"}</span>
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 p-3">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400 mb-1">Original</div>
          <div className="max-h-48 overflow-y-auto whitespace-pre-wrap text-xs text-zinc-500">{s.original}</div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-violet-500 mb-1">Proposed</div>
          {editing ? (
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} className="w-full rounded-md border border-violet-200 p-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-violet-400" />
          ) : (
            <div className="max-h-48 overflow-y-auto whitespace-pre-wrap text-xs text-zinc-900">{s.proposed}</div>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1.5 px-3 pb-3">
        <button onClick={() => onAccept(editing ? text : s.proposed)} disabled={!text.trim()} className="flex items-center gap-1 rounded-md bg-violet-600 text-white px-2.5 py-1 text-xs hover:bg-violet-700 disabled:opacity-40">
          <Check size={12} /> {editing ? "Accept edited" : "Accept"}
        </button>
        {!editing && (
          <button onClick={() => setEditing(true)} className="flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1 text-xs hover:bg-zinc-50">
            <Pencil size={12} /> Edit then accept
          </button>
        )}
        <button onClick={onReject} className="flex items-center gap-1 rounded-md px-2.5 py-1 text-xs text-zinc-500 hover:bg-zinc-100 ml-auto">
          <X size={12} /> Reject
        </button>
      </div>
      {s.targetKind === "ink" && (
        <p className="px-3 pb-3 -mt-1 text-[11px] text-zinc-400">Accepting adds a typed block beside your handwriting; the handwriting stays.</p>
      )}
    </div>
  );
}

export function SuggestionCards({
  suggestions,
  onAccept,
  onReject,
}: {
  suggestions: Doc<"suggestions">[];
  onAccept: (s: Doc<"suggestions">, finalText: string) => void;
  onReject: (s: Doc<"suggestions">) => void;
}) {
  if (suggestions.length === 0) return null;
  return (
    <div className="absolute bottom-4 right-4 z-20 flex flex-col gap-3 max-h-[70%] overflow-y-auto">
      {suggestions.map((s) => (
        <SuggestionCard key={s._id} s={s} onAccept={(t) => onAccept(s, t)} onReject={() => onReject(s)} />
      ))}
    </div>
  );
}
