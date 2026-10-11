"use client";

import { useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { ListChecks, Loader2, Plus, Trash2, Trophy, Users } from "lucide-react";
import { toast } from "sonner";

type QType = "mcq" | "truefalse" | "short";
type Level = "easy" | "medium" | "hard";

function errText(err: unknown) {
  if (err && typeof err === "object" && "data" in err && typeof err.data === "string") return err.data;
  return "Couldn't create the quiz. Please try again.";
}

function CreateQuiz({
  groupId,
  items,
  onClose,
}: {
  groupId: Id<"groups">;
  items: { _id: Id<"groupItems">; title: string }[];
  onClose: () => void;
}) {
  const router = useRouter();
  const create = useAction(api.generate.createGroupQuiz);
  const [itemId, setItemId] = useState<string>(items[0]?._id ?? "");
  const [count, setCount] = useState(8);
  const [types, setTypes] = useState<QType[]>(["mcq", "truefalse", "short"]);
  const [difficulty, setDifficulty] = useState<Level>("medium");
  const [busy, setBusy] = useState(false);
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="bg-white rounded-xl p-6 max-w-md w-full shadow-lg flex flex-col gap-4">
        <h3 className="font-semibold text-zinc-900">Create a group quiz</h3>
        <p className="text-xs text-zinc-500 -mt-2">Everyone in the group can take it and compare scores on the leaderboard.</p>
        <label className="text-xs text-zinc-600 flex flex-col gap-1">
          From library item
          <select value={itemId} onChange={(e) => setItemId(e.target.value)} className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm">
            {items.map((i) => <option key={i._id} value={i._id}>{i.title}</option>)}
          </select>
        </label>
        <label className="text-xs text-zinc-600 flex flex-col gap-1">
          {count} questions
          <input type="range" min={5} max={20} value={count} onChange={(e) => setCount(Number(e.target.value))} />
        </label>
        <div className="flex flex-wrap gap-3 text-sm">
          {([["mcq", "Multiple choice"], ["truefalse", "True / false"], ["short", "Short answer"]] as [QType, string][]).map(([t, label]) => (
            <label key={t} className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={types.includes(t)}
                onChange={(e) => setTypes((prev) => (e.target.checked ? [...prev, t] : prev.filter((x) => x !== t)))}
              />
              {label}
            </label>
          ))}
        </div>
        <div className="flex gap-1">
          {(["easy", "medium", "hard"] as Level[]).map((d) => (
            <button key={d} onClick={() => setDifficulty(d)} className={`flex-1 rounded-lg border px-2 py-1.5 text-sm capitalize ${difficulty === d ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 hover:bg-zinc-50"}`}>
              {d}
            </button>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} disabled={busy} className="rounded-lg px-3 py-1.5 text-sm border border-zinc-200">Cancel</button>
          <button
            disabled={busy || !itemId || types.length === 0}
            onClick={async () => {
              setBusy(true);
              try {
                const quizId = await create({ itemId: itemId as Id<"groupItems">, count, types, difficulty });
                router.push(`/groups/${groupId}/quiz/${quizId}`);
              } catch (err) {
                toast.error(errText(err));
                setBusy(false);
              }
            }}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm bg-zinc-900 text-white disabled:opacity-40"
          >
            {busy && <Loader2 size={14} className="animate-spin" />} {busy ? "Writing questions…" : "Create quiz"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function GroupQuizzes({
  groupId,
  canCreate,
  items,
}: {
  groupId: Id<"groups">;
  canCreate: boolean;
  items: { _id: Id<"groupItems">; title: string }[];
}) {
  const quizzes = useQuery(api.quizzes.listForGroup, { groupId });
  const remove = useMutation(api.quizzes.deleteGroupQuiz);
  const [creating, setCreating] = useState(false);
  return (
    <div className="flex flex-col gap-4 max-w-3xl">
      <div className="flex items-center gap-3">
        <p className="text-sm text-zinc-600 flex-1">
          Quizzes written from the group library. Take them, then see how you rank.
        </p>
        {canCreate && (
          <button
            disabled={items.length === 0}
            title={items.length === 0 ? "Add something to the library first" : undefined}
            onClick={() => setCreating(true)}
            className="flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm text-white hover:bg-zinc-700 disabled:opacity-40"
          >
            <Plus size={14} /> New quiz
          </button>
        )}
      </div>
      {quizzes === undefined ? (
        <p className="text-sm text-zinc-400">Loading…</p>
      ) : quizzes.length === 0 ? (
        <p className="text-sm text-zinc-500">
          No group quizzes yet.{canCreate ? "" : " Curators can create them."}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {quizzes.map((q) => (
            <li key={q._id} data-testid="group-quiz" className="group rounded-xl border border-zinc-200 bg-white p-4 flex items-center gap-3">
              <ListChecks size={18} className="text-zinc-400 shrink-0" />
              <div className="min-w-0 flex-1">
                <Link href={`/groups/${groupId}/quiz/${q._id}`} className="font-medium text-zinc-900 hover:underline truncate block">{q.title}</Link>
                <div className="text-xs text-zinc-500 flex items-center gap-2 flex-wrap">
                  <span>{q.count} questions · <span className="capitalize">{q.difficulty}</span></span>
                  <span>· by {q.createdBy}</span>
                  <span className="flex items-center gap-0.5"><Users size={11} /> {q.takers} taken</span>
                </div>
              </div>
              {q.myBest !== null ? (
                <span className="flex items-center gap-1 text-sm text-zinc-700">
                  <Trophy size={14} className="text-amber-500" /> {Math.round(q.myBest * 100)}% · #{q.myRank}
                </span>
              ) : (
                <Link href={`/groups/${groupId}/quiz/${q._id}`} className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm hover:bg-zinc-50">Take quiz</Link>
              )}
              {q.canDelete && (
                <button
                  onClick={() => confirm(`Delete "${q.title}" and everyone's scores?`) && void remove({ quizId: q._id }).then(() => toast.success("Quiz deleted"))}
                  className="opacity-0 group-hover:opacity-100 text-zinc-300 hover:text-red-600"
                  aria-label="Delete quiz"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {creating && <CreateQuiz groupId={groupId} items={items} onClose={() => setCreating(false)} />}
    </div>
  );
}
