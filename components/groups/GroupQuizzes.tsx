"use client";

import { useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Button, Chip, Dialog, buttonClass, cx, selectClass } from "@/components/ui/kit";
import { ListChecks, Loader2, Plus, Trash2, Trophy, Users } from "lucide-react";
import { toast } from "sonner";

type QType = "mcq" | "truefalse" | "short";
type Level = "easy" | "medium" | "hard";

const labelClass = "flex flex-col gap-1.5 text-xs font-bold uppercase tracking-wide text-black/60";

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
    <Dialog title="Create a group quiz" onClose={() => !busy && onClose()} width="max-w-md">
      <div className="flex flex-col gap-4">
        <p className="-mt-2 text-sm font-medium text-black/60">
          Everyone in the group can take it and compare scores on the leaderboard.
        </p>
        <label className={labelClass}>
          From library item
          <select value={itemId} onChange={(e) => setItemId(e.target.value)} className={selectClass}>
            {items.map((i) => <option key={i._id} value={i._id}>{i.title}</option>)}
          </select>
        </label>
        <label className={labelClass}>
          {count} questions
          <input type="range" min={5} max={20} value={count} onChange={(e) => setCount(Number(e.target.value))} className="accent-black" />
        </label>
        <div className="flex flex-wrap gap-3 text-sm font-semibold">
          {([["mcq", "Multiple choice"], ["truefalse", "True / false"], ["short", "Short answer"]] as [QType, string][]).map(([t, label]) => (
            <label key={t} className="flex items-center gap-1.5">
              <input
                type="checkbox"
                className="accent-black"
                checked={types.includes(t)}
                onChange={(e) => setTypes((prev) => (e.target.checked ? [...prev, t] : prev.filter((x) => x !== t)))}
              />
              {label}
            </label>
          ))}
        </div>
        <div className="flex gap-1.5">
          {(["easy", "medium", "hard"] as Level[]).map((d) => (
            <button
              key={d}
              onClick={() => setDifficulty(d)}
              className={cx(
                "h-9 flex-1 rounded-full border-2 border-black text-sm font-semibold capitalize transition-colors",
                difficulty === d ? "bg-black text-white" : "bg-white hover:bg-brand-pale-yellow",
              )}
            >
              {d}
            </button>
          ))}
        </div>
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button
            variant="accent"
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
          >
            {busy && <Loader2 size={14} className="animate-spin" />} {busy ? "Writing questions…" : "Create quiz"}
          </Button>
        </div>
      </div>
    </Dialog>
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
    <div className="flex max-w-3xl flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-sm font-semibold text-black/65">
          Quizzes written from the group library. Take them, then see how you rank.
        </p>
        {canCreate && (
          <Button
            variant="accent"
            size="sm"
            disabled={items.length === 0}
            title={items.length === 0 ? "Add something to the library first" : undefined}
            onClick={() => setCreating(true)}
          >
            <Plus size={14} /> New quiz
          </Button>
        )}
      </div>
      {quizzes === undefined ? (
        <p className="text-sm font-semibold text-black/50">Loading…</p>
      ) : quizzes.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed border-black/40 bg-white/40 p-8 text-center text-sm font-semibold text-black/60">
          No group quizzes yet.{canCreate ? "" : " Curators can create them."}
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {quizzes.map((q) => (
            <li key={q._id} data-testid="group-quiz" className="group flex flex-wrap items-center gap-3 rounded-3xl border-2 border-black bg-white p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-pale-blue">
                <ListChecks size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <Link href={`/groups/${groupId}/quiz/${q._id}`} className="block truncate font-display text-xl leading-tight tracking-tight hover:underline">
                  {q.title}
                </Link>
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-black/60">
                  <span>{q.count} questions · <span className="capitalize">{q.difficulty}</span></span>
                  <span>· by {q.createdBy}</span>
                  <span className="flex items-center gap-0.5"><Users size={11} /> {q.takers} taken</span>
                </div>
              </div>
              {q.myBest !== null ? (
                <Chip tone="yellow">
                  <Trophy size={13} /> {Math.round(q.myBest * 100)}% · #{q.myRank}
                </Chip>
              ) : (
                <Link href={`/groups/${groupId}/quiz/${q._id}`} className={buttonClass("primary", "sm")}>Take quiz</Link>
              )}
              {q.canDelete && (
                <button
                  onClick={() => confirm(`Delete "${q.title}" and everyone's scores?`) && void remove({ quizId: q._id }).then(() => toast.success("Quiz deleted"))}
                  className="grid size-8 place-items-center rounded-full text-black/35 opacity-0 transition-colors hover:bg-red-600 hover:text-white group-hover:opacity-100"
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
