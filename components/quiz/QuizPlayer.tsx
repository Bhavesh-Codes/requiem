"use client";

import { use, useState } from "react";
import { useAction, useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { AuthGate } from "@/components/AuthGate";
import { Markdown } from "@/components/ai/Markdown";
import { ArrowLeft, Check, X, Loader2, RotateCcw, Trophy } from "lucide-react";
import { toast } from "sonner";

const TYPE_LABEL = { mcq: "Multiple choice", truefalse: "True / false", short: "Short answer" } as const;

function Leaderboard({ quizId }: { quizId: Id<"quizzes"> }) {
  const rows = useQuery(api.quizzes.leaderboard, { quizId });
  if (!rows || rows.length === 0) return null;
  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-5" data-testid="leaderboard">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-800 mb-2">
        <Trophy size={15} className="text-amber-500" /> Leaderboard
      </h2>
      <ol className="flex flex-col gap-1 text-sm">
        {rows.map((r) => (
          <li key={r.rank} className={`flex items-center gap-2 rounded-md px-2 py-1 ${r.isMe ? "bg-amber-50 font-medium" : ""}`}>
            <span className="w-6 text-zinc-400">#{r.rank}</span>
            <span className="flex-1 truncate">{r.name}{r.isMe && " (you)"}</span>
            <span className="tabular-nums">{Math.round(r.score * 100)}%</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// The quiz player. Notebook quizzes link back to the notebook's pages; group
// quizzes link to the library item and show a leaderboard once taken.
function Quiz({
  quizId,
  backHref,
  sourceHref,
}: {
  quizId: Id<"quizzes">;
  backHref: string;
  sourceHref: (pageId: Id<"pages">, number: number) => string;
}) {
  const quiz = useQuery(api.quizzes.get, { quizId });
  const submit = useAction(api.quizzes.submit);
  const [answers, setAnswers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [retaking, setRetaking] = useState(false);

  if (quiz === undefined) return <div className="min-h-screen flex items-center justify-center text-zinc-400">Loading quiz…</div>;
  const review = !retaking ? quiz.attempt : null;
  const answered = quiz.questions.filter((_, i) => (answers[i] ?? "").trim()).length;

  async function onSubmit() {
    if (!quiz) return;
    setBusy(true);
    try {
      await submit({ quizId, answers: quiz.questions.map((_, i) => answers[i] ?? "") });
      setRetaking(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      toast.error("Couldn't grade the quiz. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const setAnswer = (i: number, value: string) =>
    setAnswers((prev) => {
      const next = [...prev];
      next[i] = value;
      return next;
    });

  return (
    <div className="min-h-screen bg-zinc-50">
      <header className="sticky top-0 z-10 bg-white border-b border-zinc-200 px-6 py-3 flex items-center gap-3">
        <Link href={backHref} className="text-zinc-400 hover:text-zinc-900" aria-label="Back"><ArrowLeft size={18} /></Link>
        <div className="min-w-0 flex-1">
          <h1 className="font-semibold text-zinc-900 truncate">{quiz.title}</h1>
          <p className="text-xs text-zinc-500 capitalize">{quiz.questions.length} questions · {quiz.difficulty}</p>
        </div>
        {review && (
          <button onClick={() => { setRetaking(true); setAnswers([]); }} className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm hover:bg-zinc-50">
            <RotateCcw size={14} /> Retake
          </button>
        )}
      </header>

      <main className="mx-auto max-w-2xl px-6 py-8 flex flex-col gap-5">
        {review && (
          <section className="rounded-xl border border-zinc-200 bg-white p-5" data-testid="quiz-score">
            <div className="text-3xl font-semibold text-zinc-900">{Math.round(review.score * 100)}%</div>
            <p className="text-sm text-zinc-500">
              {review.review.filter((r) => r.correct).length} of {quiz.questions.length} correct
            </p>
            {review.perTopic.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {review.perTopic.map((t) => (
                  <span key={t.topic} className={`text-xs rounded-full px-2 py-0.5 ${t.correct === t.total ? "bg-emerald-50 text-emerald-700" : t.correct === 0 ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>
                    {t.topic}: {t.correct}/{t.total}
                  </span>
                ))}
              </div>
            )}
          </section>
        )}

        {review && quiz.groupId && <Leaderboard quizId={quizId} />}

        {quiz.questions.map((q, i) => {
          const r = review?.review[i];
          return (
            <section key={i} data-testid="quiz-question" className={`rounded-xl border bg-white p-5 ${r ? (r.correct ? "border-emerald-200" : "border-red-200") : "border-zinc-200"}`}>
              <div className="flex items-center gap-2 text-xs text-zinc-500 mb-2">
                <span className="font-medium text-zinc-700">Q{i + 1}</span>
                <span>{TYPE_LABEL[q.type]}</span>
                <span>·</span>
                <span>{q.topic}</span>
                {q.source && (
                  <Link href={sourceHref(q.source.pageId, q.source.number)} className="ml-auto rounded-full bg-blue-50 border border-blue-200 px-1.5 text-[11px] text-blue-700 hover:bg-blue-100">
                    From Page {q.source.number}
                  </Link>
                )}
              </div>
              <div className="text-zinc-900 mb-3"><Markdown>{q.question}</Markdown></div>

              {q.options && !r && (
                <div className="flex flex-col gap-1.5" role="radiogroup">
                  {q.options.map((o) => (
                    <label key={o} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer ${answers[i] === o ? "border-zinc-900 bg-zinc-50" : "border-zinc-200 hover:bg-zinc-50"}`}>
                      <input type="radio" name={`q${i}`} value={o} checked={answers[i] === o} onChange={() => setAnswer(i, o)} />
                      {o}
                    </label>
                  ))}
                </div>
              )}
              {!q.options && !r && (
                <textarea value={answers[i] ?? ""} onChange={(e) => setAnswer(i, e.target.value)} rows={3} placeholder="Your answer…" className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900" />
              )}

              {r && (
                <div className="flex flex-col gap-2 text-sm">
                  <div className={`flex items-start gap-2 ${r.correct ? "text-emerald-700" : "text-red-700"}`}>
                    {r.correct ? <Check size={16} className="mt-0.5 shrink-0" /> : <X size={16} className="mt-0.5 shrink-0" />}
                    <span>Your answer: {r.given || <em>no answer</em>}</span>
                  </div>
                  {!r.correct && <div className="text-zinc-700"><span className="font-medium">Correct answer:</span> {r.answer}</div>}
                  {r.feedback && <div className="text-zinc-600">{r.feedback}</div>}
                  {r.explanation && <div className="text-zinc-500 text-xs"><Markdown>{r.explanation}</Markdown></div>}
                </div>
              )}
            </section>
          );
        })}

        {!review && (
          <button onClick={() => void onSubmit()} disabled={busy || answered === 0} className="flex items-center justify-center gap-2 rounded-lg bg-zinc-900 text-white py-2.5 text-sm hover:bg-zinc-700 disabled:opacity-40">
            {busy ? <><Loader2 size={14} className="animate-spin" /> Grading…</> : `Submit (${answered}/${quiz.questions.length} answered)`}
          </button>
        )}
      </main>
    </div>
  );
}

export function QuizClient({ params }: { params: Promise<{ projectId: string; quizId: string }> }) {
  const { projectId, quizId } = use(params);
  return (
    <AuthGate>
      <Quiz
        quizId={quizId as Id<"quizzes">}
        backHref={`/project/${projectId}`}
        sourceHref={(pageId) => `/project/${projectId}?page=${pageId}`}
      />
    </AuthGate>
  );
}

// A quiz shared with a group: sources open the library item's viewer.
export function GroupQuizClient({ params }: { params: Promise<{ groupId: string; quizId: string }> }) {
  const { groupId, quizId } = use(params);
  return (
    <AuthGate>
      <GroupQuiz groupId={groupId} quizId={quizId as Id<"quizzes">} />
    </AuthGate>
  );
}

function GroupQuiz({ groupId, quizId }: { groupId: string; quizId: Id<"quizzes"> }) {
  const quiz = useQuery(api.quizzes.get, { quizId });
  const itemId = quiz?.itemId;
  return (
    <Quiz
      quizId={quizId}
      backHref={`/groups/${groupId}`}
      sourceHref={(_, number) => (itemId ? `/groups/${groupId}/items/${itemId}?page=${number}` : `/groups/${groupId}`)}
    />
  );
}
