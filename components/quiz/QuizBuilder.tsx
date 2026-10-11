"use client";

import { useState } from "react";
import { useAction, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";

type QType = "mcq" | "truefalse" | "short";
type Level = "easy" | "medium" | "hard";

const TYPE_LABELS: [QType, string][] = [
  ["mcq", "Multiple choice"],
  ["truefalse", "True / false"],
  ["short", "Short answer"],
];

function errText(err: unknown) {
  if (err && typeof err === "object" && "data" in err && typeof err.data === "string") return err.data;
  return "Couldn't create the quiz. Please try again.";
}

export function QuizBuilder({
  projectId,
  pageId,
  initialScope,
  onClose,
}: {
  projectId: Id<"projects">;
  pageId: Id<"pages"> | null;
  initialScope: "page" | "project";
  onClose: () => void;
}) {
  const router = useRouter();
  const createQuiz = useAction(api.generate.createQuiz);
  const recent = useQuery(api.quizzes.listForProject, { projectId });
  const [scope, setScope] = useState(initialScope);
  const [count, setCount] = useState(8);
  const [types, setTypes] = useState<QType[]>(["mcq", "truefalse", "short"]);
  const [difficulty, setDifficulty] = useState<Level>("medium");
  const [busy, setBusy] = useState(false);

  async function onCreate() {
    setBusy(true);
    try {
      const quizId = await createQuiz({
        projectId,
        scope,
        pageId: scope === "page" && pageId ? pageId : undefined,
        count,
        types,
        difficulty,
      });
      router.push(`/project/${projectId}/quiz/${quizId}`);
    } catch (err) {
      toast.error(errText(err));
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="bg-white rounded-xl shadow-lg w-full max-w-md p-6 flex flex-col gap-4">
        <div className="flex items-center">
          <h3 className="font-semibold text-zinc-900 flex-1">Create a quiz</h3>
          <button onClick={onClose} disabled={busy} aria-label="Close" className="text-zinc-400 hover:text-zinc-900"><X size={18} /></button>
        </div>

        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-xs font-medium text-zinc-600 mb-1">From</legend>
          <div className="flex rounded-lg bg-zinc-100 p-0.5 text-xs" role="radiogroup" aria-label="Quiz scope">
            {(["page", "project"] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={scope === s} disabled={s === "page" && !pageId} onClick={() => setScope(s)} className={`flex-1 rounded-md py-1 ${scope === s ? "bg-white shadow-sm font-medium text-zinc-900" : "text-zinc-500"}`}>
                {s === "page" ? "This page" : "Whole notebook"}
              </button>
            ))}
          </div>
        </fieldset>

        <label className="flex flex-col gap-1 text-xs font-medium text-zinc-600">
          Questions: {count}
          <input type="range" min={5} max={20} value={count} onChange={(e) => setCount(Number(e.target.value))} className="accent-zinc-900" />
        </label>

        <fieldset className="flex flex-col gap-1">
          <legend className="text-xs font-medium text-zinc-600 mb-1">Question types</legend>
          {TYPE_LABELS.map(([t, label]) => (
            <label key={t} className="flex items-center gap-2 text-sm text-zinc-700">
              <input
                type="checkbox"
                checked={types.includes(t)}
                onChange={(e) => setTypes(e.target.checked ? [...types, t] : types.filter((x) => x !== t))}
              />
              {label}
            </label>
          ))}
        </fieldset>

        <fieldset className="flex flex-col gap-1">
          <legend className="text-xs font-medium text-zinc-600 mb-1">Difficulty</legend>
          <div className="flex gap-2">
            {(["easy", "medium", "hard"] as const).map((d) => (
              <button key={d} type="button" onClick={() => setDifficulty(d)} aria-pressed={difficulty === d} className={`flex-1 rounded-lg border px-2 py-1.5 text-sm capitalize ${difficulty === d ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 hover:bg-zinc-50"}`}>
                {d}
              </button>
            ))}
          </div>
        </fieldset>

        <button onClick={() => void onCreate()} disabled={busy || types.length === 0} className="flex items-center justify-center gap-2 rounded-lg bg-zinc-900 text-white py-2 text-sm hover:bg-zinc-700 disabled:opacity-40">
          {busy ? <><Loader2 size={14} className="animate-spin" /> Writing questions from your notes…</> : "Create quiz"}
        </button>

        {recent && recent.length > 0 && (
          <div className="border-t border-zinc-200 pt-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-1.5">Recent quizzes</h4>
            <ul className="flex flex-col gap-1 max-h-36 overflow-y-auto">
              {recent.map((q) => (
                <li key={q._id}>
                  <Link href={`/project/${projectId}/quiz/${q._id}`} className="flex items-center gap-2 text-xs text-zinc-700 hover:underline">
                    <span className="flex-1 truncate">{q.title}</span>
                    <span className="text-zinc-400">{q.count} Q · {q.difficulty}</span>
                    <span className={q.score === null ? "text-zinc-400" : "font-medium"}>{q.score === null ? "not taken" : `${Math.round(q.score * 100)}%`}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
