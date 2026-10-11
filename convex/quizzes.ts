import {
  action,
  query,
  mutation,
  internalQuery,
  internalMutation,
  QueryCtx,
  MutationCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { v, ConvexError } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { generateText, Output } from "ai";
import { z } from "zod";
import { requireGroupPermission, requireProject, userLabel } from "./helpers";
import { withTextModel } from "./ai/models";
import { GRADING_PROMPT } from "./ai/prompts";
import { can } from "./lib/groupRoles";

type Level = "easy" | "medium" | "hard";
const LEVELS: Level[] = ["easy", "medium", "hard"];

// My own notebook's quizzes, or a quiz shared with a group I'm in.
async function requireQuiz(ctx: QueryCtx, quizId: Id<"quizzes">) {
  const quiz = await ctx.db.get(quizId);
  if (!quiz) throw new ConvexError("Quiz not found");
  const { userId } = quiz.groupId
    ? await requireGroupPermission(ctx, quiz.groupId, "discuss")
    : await requireProject(ctx, quiz.projectId);
  return { userId, quiz };
}

async function latestAttempt(ctx: QueryCtx, userId: Id<"users">, quizId: Id<"quizzes">) {
  return await ctx.db
    .query("quizAttempts")
    .withIndex("by_user_quiz", (q) => q.eq("userId", userId).eq("quizId", quizId))
    .order("desc")
    .first();
}

async function pageNumbers(ctx: QueryCtx, projectId: Id<"projects">) {
  const pages = await ctx.db
    .query("pages")
    .withIndex("by_project_order", (q) => q.eq("projectId", projectId))
    .take(500);
  return new Map(pages.map((p, i) => [p._id as string, { number: i + 1, title: p.title }]));
}

// Questions without answers until the quiz is submitted; afterwards the
// full review (answers, explanations, feedback).
export const get = query({
  args: { quizId: v.id("quizzes") },
  handler: async (ctx, args) => {
    const { userId, quiz } = await requireQuiz(ctx, args.quizId);
    const attempt = await latestAttempt(ctx, userId, quiz._id);
    const numbers = await pageNumbers(ctx, quiz.projectId);
    return {
      _id: quiz._id,
      projectId: quiz.projectId,
      groupId: quiz.groupId ?? null,
      itemId: quiz.itemId ?? null,
      title: quiz.title ?? "Quiz",
      difficulty: quiz.difficulty,
      questions: quiz.questions.map((q) => ({
        type: q.type,
        question: q.question,
        options: q.options ?? null,
        topic: q.topic,
        source: q.sourcePageId
          ? { pageId: q.sourcePageId, ...(numbers.get(q.sourcePageId) ?? { number: 0, title: "" }) }
          : null,
      })),
      attempt: attempt
        ? {
            score: attempt.score,
            perTopic: attempt.perTopic ?? [],
            review: quiz.questions.map((q, i) => ({
              answer: q.answer,
              explanation: q.explanation ?? null,
              given: attempt.answers[i]?.given ?? "",
              correct: attempt.answers[i]?.correct ?? false,
              feedback: attempt.answers[i]?.feedback ?? null,
            })),
          }
        : null,
    };
  },
});

export const listForProject = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const { userId } = await requireProject(ctx, args.projectId);
    const quizzes = await ctx.db
      .query("quizzes")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .take(20);
    return Promise.all(
      quizzes.map(async (q) => {
        const attempt = await latestAttempt(ctx, userId, q._id);
        return {
          _id: q._id,
          title: q.title ?? "Quiz",
          count: q.questions.length,
          difficulty: q.difficulty,
          createdAt: q._creationTime,
          score: attempt?.score ?? null,
        };
      }),
    );
  },
});

// Each person's best attempt, best first. A person's first attempt at their
// top score is kept, so ties go to whoever got there first.
function bestBy(attempts: Doc<"quizAttempts">[]) {
  const best = new Map<Id<"users">, Doc<"quizAttempts">>();
  for (const a of attempts) {
    const prev = best.get(a.userId);
    if (!prev || a.score > prev.score) best.set(a.userId, a);
  }
  return [...best.values()].sort(
    (a, b) => b.score - a.score || a._creationTime - b._creationTime,
  );
}

// Quizzes shared with a group, newest first, with my score and how many
// members have taken each.
export const listForGroup = query({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    const { userId, membership } = await requireGroupPermission(ctx, args.groupId, "view");
    const quizzes = await ctx.db
      .query("quizzes")
      .withIndex("by_group", (q) => q.eq("groupId", args.groupId))
      .order("desc")
      .take(50);
    return Promise.all(
      quizzes.map(async (q) => {
        const attempts = await ctx.db
          .query("quizAttempts")
          .withIndex("by_quiz", (a) => a.eq("quizId", q._id))
          .take(2000);
        const ranked = bestBy(attempts);
        const mine = ranked.findIndex((a) => a.userId === userId);
        return {
          _id: q._id,
          title: q.title ?? "Quiz",
          count: q.questions.length,
          difficulty: q.difficulty,
          createdAt: q._creationTime,
          createdBy: q.createdBy ? await userLabel(ctx, q.createdBy) : "Unknown",
          canDelete: q.createdBy === userId || can(membership.role, "moderate"),
          takers: ranked.length,
          myBest: mine >= 0 ? ranked[mine].score : null,
          myRank: mine >= 0 ? mine + 1 : null,
        };
      }),
    );
  },
});

export const leaderboard = query({
  args: { quizId: v.id("quizzes") },
  handler: async (ctx, args) => {
    const { userId, quiz } = await requireQuiz(ctx, args.quizId);
    if (!quiz.groupId) return [];
    const attempts = await ctx.db
      .query("quizAttempts")
      .withIndex("by_quiz", (q) => q.eq("quizId", quiz._id))
      .take(2000);
    return Promise.all(
      bestBy(attempts)
        .slice(0, 20)
        .map(async (a, i) => ({
          rank: i + 1,
          name: await userLabel(ctx, a.userId),
          score: a.score,
          isMe: a.userId === userId,
        })),
    );
  },
});

// The quiz's author or a curator+ can remove a group quiz.
export const deleteGroupQuiz = mutation({
  args: { quizId: v.id("quizzes") },
  handler: async (ctx, args) => {
    const quiz = await ctx.db.get(args.quizId);
    if (!quiz?.groupId) throw new ConvexError("Quiz not found");
    const { userId, membership } = await requireGroupPermission(ctx, quiz.groupId, "view");
    if (quiz.createdBy !== userId && !can(membership.role, "moderate")) {
      throw new ConvexError("Only the quiz's author or a curator can delete it");
    }
    const attempts = await ctx.db
      .query("quizAttempts")
      .withIndex("by_quiz", (q) => q.eq("quizId", quiz._id))
      .take(2000);
    for (const a of attempts) await ctx.db.delete("quizAttempts", a._id);
    await ctx.db.delete("quizzes", quiz._id);
  },
});

export const loadForGrading = internalQuery({
  args: { quizId: v.id("quizzes") },
  handler: async (ctx, args) => {
    const { quiz } = await requireQuiz(ctx, args.quizId);
    // notes for the pages short answers came from, for fair grading
    const sourceIds = [
      ...new Set(
        quiz.questions
          .filter((q) => q.type === "short" && q.sourcePageId)
          .map((q) => q.sourcePageId as Id<"pages">),
      ),
    ];
    let notes = "";
    for (const pageId of sourceIds) {
      const e = await ctx.db
        .query("pageExtractions")
        .withIndex("by_page", (q) => q.eq("pageId", pageId))
        .unique();
      if (e?.text) notes += `${e.text}\n\n`;
    }
    return { questions: quiz.questions, notes: notes.slice(0, 8000) };
  },
});

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export const submit = action({
  args: { quizId: v.id("quizzes"), answers: v.array(v.string()) },
  handler: async (ctx, args): Promise<Id<"quizAttempts">> => {
    const { questions, notes } = await ctx.runQuery(internal.quizzes.loadForGrading, {
      quizId: args.quizId,
    });
    const graded = questions.map((q, i) => {
      const given = (args.answers[i] ?? "").trim();
      return {
        given,
        correct: q.type !== "short" && given !== "" && norm(given) === norm(q.answer),
        feedback: undefined as string | undefined,
      };
    });

    // One AI call grades every non-empty short answer.
    const shortIdx = questions
      .map((q, i) => (q.type === "short" && graded[i].given ? i : -1))
      .filter((i) => i >= 0);
    for (const i of questions.map((q, i) => (q.type === "short" && !graded[i].given ? i : -1))) {
      if (i >= 0) graded[i].feedback = "No answer given.";
    }
    if (shortIdx.length) {
      const items = shortIdx
        .map(
          (i, n) =>
            `#${n}\nQuestion: ${questions[i].question}\nExpected answer: ${questions[i].answer}\nStudent's answer: ${graded[i].given}`,
        )
        .join("\n\n");
      const grades = await withTextModel(async ({ model, providerOptions }) => {
        const r = await generateText({
          model,
          providerOptions,
          output: Output.object({
            schema: z.object({
              grades: z.array(z.object({ index: z.number().int(), correct: z.boolean(), feedback: z.string() })),
            }),
          }),
          system: GRADING_PROMPT,
          prompt: `Notes:\n${notes || "(no notes available)"}\n\nAnswers to grade (use the # number as index):\n\n${items}`,
        });
        return r.output.grades;
      });
      for (const g of grades) {
        const i = shortIdx[g.index];
        if (i === undefined) continue;
        graded[i].correct = g.correct;
        graded[i].feedback = g.feedback.trim();
      }
    }
    return await ctx.runMutation(internal.quizzes.saveAttempt, {
      quizId: args.quizId,
      answers: graded,
    });
  },
});

function nextLevel(current: Level, correct: number, total: number): Level {
  if (total < 3) return current;
  const accuracy = correct / total;
  const i = LEVELS.indexOf(current);
  if (accuracy > 0.8) return LEVELS[Math.min(2, i + 1)];
  if (accuracy < 0.5) return LEVELS[Math.max(0, i - 1)];
  return current;
}

export const saveAttempt = internalMutation({
  args: {
    quizId: v.id("quizzes"),
    answers: v.array(
      v.object({ given: v.string(), correct: v.boolean(), feedback: v.optional(v.string()) }),
    ),
  },
  handler: async (ctx, args) => {
    const { userId, quiz } = await requireQuiz(ctx, args.quizId);
    const byTopic = new Map<string, { correct: number; total: number }>();
    quiz.questions.forEach((q, i) => {
      const t = byTopic.get(q.topic) ?? { correct: 0, total: 0 };
      t.total++;
      if (args.answers[i]?.correct) t.correct++;
      byTopic.set(q.topic, t);
    });
    const perTopic = [...byTopic.entries()].map(([topic, t]) => ({ topic, ...t }));
    const correct = args.answers.filter((a) => a.correct).length;
    const attemptId = await ctx.db.insert("quizAttempts", {
      quizId: quiz._id,
      projectId: quiz.projectId,
      userId,
      answers: args.answers,
      score: quiz.questions.length ? correct / quiz.questions.length : 0,
      perTopic,
    });
    for (const t of perTopic) await bumpTopic(ctx, userId, quiz, t);
    return attemptId;
  },
});

// Running accuracy per topic; the level moves up above 80% and down below
// 50% (after at least 3 answers), which the adaptive quiz builds on.
async function bumpTopic(
  ctx: MutationCtx,
  userId: Id<"users">,
  quiz: Doc<"quizzes">,
  t: { topic: string; correct: number; total: number },
) {
  const existing = await ctx.db
    .query("topicStats")
    .withIndex("by_user_project_topic", (q) =>
      q.eq("userId", userId).eq("projectId", quiz.projectId).eq("topic", t.topic),
    )
    .unique();
  if (existing) {
    const correct = existing.correct + t.correct;
    const total = existing.total + t.total;
    await ctx.db.patch("topicStats", existing._id, {
      correct,
      total,
      level: nextLevel(existing.level, correct, total),
    });
  } else {
    await ctx.db.insert("topicStats", {
      userId,
      projectId: quiz.projectId,
      topic: t.topic,
      correct: t.correct,
      total: t.total,
      level: nextLevel(quiz.difficulty, t.correct, t.total),
    });
  }
}
