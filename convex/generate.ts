import {
  action,
  query,
  mutation,
  internalQuery,
  internalMutation,
  QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { v, ConvexError } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { generateText, Output } from "ai";
import { z } from "zod";
import { logActivity, requireGroupPermission, requireProject } from "./helpers";
import { withTextModel } from "./ai/models";
import { SUMMARY_PROMPT, MERGE_SUMMARIES_PROMPT, quizPrompt } from "./ai/prompts";
import { batchPages, formatNotes, splitCount, type NotePage } from "./lib/notes";

const scope = v.union(v.literal("page"), v.literal("project"));
const level = v.union(v.literal("easy"), v.literal("medium"), v.literal("hard"));
const qType = v.union(v.literal("mcq"), v.literal("truefalse"), v.literal("short"));

// The notes an AI action works from, after checking the caller owns the
// project. Summaries and quizzes use every page (full coverage), not top-k.
async function notesOf(
  ctx: QueryCtx,
  projectId: Id<"projects">,
  onlyPageId?: Id<"pages">,
): Promise<NotePage[]> {
  const pages = await ctx.db
    .query("pages")
    .withIndex("by_project_order", (q) => q.eq("projectId", projectId))
    .take(500);
  const notes: NotePage[] = [];
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    if (onlyPageId && p._id !== onlyPageId) continue;
    const e = await ctx.db
      .query("pageExtractions")
      .withIndex("by_page", (q) => q.eq("pageId", p._id))
      .unique();
    // a stale extraction is still the best text we have for the page
    const text = e?.text ?? "";
    if (!text.trim()) continue;
    const source = p.sourceId ? await ctx.db.get(p.sourceId) : null;
    notes.push({
      pageId: p._id,
      number: i + 1,
      title: p.title,
      sourceName: source?.name ?? null,
      text,
    });
  }
  return notes;
}

export const loadNotes = internalQuery({
  args: { projectId: v.id("projects"), scope, pageId: v.optional(v.id("pages")) },
  handler: async (ctx, args) => {
    const { userId, project } = await requireProject(ctx, args.projectId);
    const pages = await notesOf(ctx, args.projectId, args.scope === "page" ? args.pageId : undefined);
    return { userId, projectTitle: project.title, pages };
  },
});

// A live group library item's notes, for someone allowed to quiz the group.
export const loadItemNotes = internalQuery({
  args: { itemId: v.id("groupItems") },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.itemId);
    if (!item || item.status !== "approved") throw new ConvexError("Item not found");
    await requireGroupPermission(ctx, item.groupId, "createQuiz");
    return {
      groupId: item.groupId,
      snapshotProjectId: item.snapshotProjectId,
      title: item.title,
      pages: await notesOf(ctx, item.snapshotProjectId),
    };
  },
});

// "Page 3 · Normalization", or just "Page 3" when the page has a default title
function pageLabel(p: NotePage) {
  return p.title.trim() === `Page ${p.number}` || /^Page d+$/.test(p.title.trim())
    ? `Page ${p.number}`
    : `Page ${p.number} · ${p.title}`;
}

function nothingToUse(scopeName: string) {
  return new ConvexError(
    scopeName === "page"
      ? "The AI hasn't read this page yet. Use “Index now” on the page, then try again."
      : "The AI hasn't read any pages in this notebook yet. Open a page and use “Index now”, then try again.",
  );
}

// --- summaries -------------------------------------------------------------

export const summarize = action({
  args: { projectId: v.id("projects"), scope, pageId: v.optional(v.id("pages")) },
  handler: async (ctx, args): Promise<{ sheetId: Id<"revisionSheets">; title: string; content: string }> => {
    const { pages, projectTitle } = await ctx.runQuery(internal.generate.loadNotes, args);
    if (pages.length === 0) throw nothingToUse(args.scope);
    const run = (system: string, prompt: string) =>
      withTextModel(async ({ model, providerOptions }) => {
        const r = await generateText({ model, providerOptions, system, prompt });
        return r.text.trim();
      });
    // Large notebooks: summarise in parts, then merge (keeps calls under the
    // per-minute token limit while still covering every page).
    const parts: string[] = [];
    for (const batch of batchPages(pages)) parts.push(await run(SUMMARY_PROMPT, formatNotes(batch)));
    const content =
      parts.length === 1
        ? parts[0]
        : await run(MERGE_SUMMARIES_PROMPT, parts.map((p, i) => `Part ${i + 1}:\n${p}`).join("\n\n"));
    const title =
      args.scope === "page"
        ? `Summary: ${pageLabel(pages[0])}`
        : `Summary: ${projectTitle}`;
    const sheetId: Id<"revisionSheets"> = await ctx.runMutation(internal.generate.saveSheet, {
      projectId: args.projectId,
      scope: args.scope,
      pageId: args.scope === "page" ? args.pageId : undefined,
      title,
      content,
    });
    return { sheetId, title, content };
  },
});

export const saveSheet = internalMutation({
  args: {
    projectId: v.id("projects"),
    scope,
    pageId: v.optional(v.id("pages")),
    title: v.string(),
    content: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireProject(ctx, args.projectId);
    return await ctx.db.insert("revisionSheets", {
      ...args,
      kind: "summary",
      createdBy: userId,
    });
  },
});

export const listSheets = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);
    const sheets = await ctx.db
      .query("revisionSheets")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .take(50);
    return sheets.map((s) => ({
      _id: s._id,
      title: s.title ?? (s.kind === "summary" ? "Summary" : "Revision sheet"),
      kind: s.kind,
      scope: s.scope,
      content: s.content,
      createdAt: s._creationTime,
    }));
  },
});

export const deleteSheet = mutation({
  args: { sheetId: v.id("revisionSheets") },
  handler: async (ctx, args) => {
    const sheet = await ctx.db.get(args.sheetId);
    if (!sheet) return;
    await requireProject(ctx, sheet.projectId);
    await ctx.db.delete("revisionSheets", sheet._id);
  },
});

// --- quizzes ---------------------------------------------------------------

// Flat shape with every field required: works with strict structured output.
const questionSchema = z.object({
  type: z.enum(["mcq", "truefalse", "short"]),
  question: z.string(),
  options: z.array(z.string()),
  correctOption: z.number().int(),
  answer: z.string(),
  topic: z.string(),
  sourcePage: z.number().int(),
  explanation: z.string(),
});

type QuizQuestion = {
  type: "mcq" | "truefalse" | "short";
  question: string;
  options?: string[];
  answer: string;
  explanation?: string;
  topic: string;
  sourcePageId?: Id<"pages">;
};

function normalize(
  q: z.infer<typeof questionSchema>,
  allowed: Set<string>,
  pageByNumber: Map<number, string>,
): QuizQuestion | null {
  if (!allowed.has(q.type) || !q.question.trim()) return null;
  const base = {
    question: q.question.trim(),
    explanation: q.explanation.trim() || undefined,
    topic: q.topic.trim().toLowerCase() || "general",
    sourcePageId: pageByNumber.get(q.sourcePage) as Id<"pages"> | undefined,
  };
  if (q.type === "mcq") {
    const options = q.options.map((o) => o.trim()).filter(Boolean).slice(0, 4);
    let idx = q.correctOption;
    if (idx < 0 || idx >= options.length) {
      idx = options.findIndex((o) => o.toLowerCase() === q.answer.trim().toLowerCase());
    }
    if (options.length < 2 || idx < 0) return null;
    return { ...base, type: "mcq", options, answer: options[idx] };
  }
  if (q.type === "truefalse") {
    const a = q.answer.trim().toLowerCase();
    if (a !== "true" && a !== "false") return null;
    return { ...base, type: "truefalse", options: ["True", "False"], answer: a === "true" ? "True" : "False" };
  }
  if (!q.answer.trim()) return null;
  return { ...base, type: "short", answer: q.answer.trim() };
}

type QuizOptions = {
  count: number;
  types: ("mcq" | "truefalse" | "short")[];
  difficulty: "easy" | "medium" | "hard";
  focusTopics?: string[];
};

// Questions covering every page, written in batches that fit the model's
// per-minute token limit, with topics and source pages checked.
async function writeQuestions(pages: NotePage[], args: QuizOptions): Promise<QuizQuestion[]> {
  const count = Math.round(Math.min(20, Math.max(5, args.count)));
  const types = [...new Set(args.types)];
  if (types.length === 0) throw new ConvexError("Pick at least one question type");
  const pageByNumber = new Map(pages.map((p) => [p.number, p.pageId]));
  const allowed = new Set<string>(types);
  const batches = batchPages(pages);
  const perBatch = splitCount(count, batches);

  const questions: QuizQuestion[] = [];
  for (let i = 0; i < batches.length; i++) {
    const want = perBatch[i];
    const out = await withTextModel(async ({ model, providerOptions }) => {
      const r = await generateText({
        model,
        providerOptions,
        output: Output.object({ schema: z.object({ questions: z.array(questionSchema) }) }),
        system: quizPrompt({ count: want, types, difficulty: args.difficulty, focusTopics: args.focusTopics }),
        prompt: formatNotes(batches[i]),
      });
      return r.output.questions;
    });
    const seen = new Set(questions.map((q) => q.question.toLowerCase()));
    for (const raw of out) {
      const q = normalize(raw, allowed, pageByNumber);
      if (q && !seen.has(q.question.toLowerCase())) {
        seen.add(q.question.toLowerCase());
        questions.push(q);
      }
      if (questions.length >= perBatch.slice(0, i + 1).reduce((a, b) => a + b, 0)) break;
    }
  }
  if (questions.length === 0) throw new ConvexError("Couldn't write questions from these notes. Try another scope.");
  return questions.slice(0, count);
}

export const createQuiz = action({
  args: {
    projectId: v.id("projects"),
    scope,
    pageId: v.optional(v.id("pages")),
    count: v.number(),
    types: v.array(qType),
    difficulty: level,
    focusTopics: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args): Promise<Id<"quizzes">> => {
    const { pages, projectTitle } = await ctx.runQuery(internal.generate.loadNotes, {
      projectId: args.projectId,
      scope: args.scope,
      pageId: args.pageId,
    });
    if (pages.length === 0) throw nothingToUse(args.scope);
    const questions = await writeQuestions(pages, args);
    const title =
      args.scope === "page"
        ? `Quiz: ${pageLabel(pages[0])}`
        : `Quiz: ${projectTitle}`;
    return await ctx.runMutation(internal.generate.saveQuiz, {
      projectId: args.projectId,
      scope: args.scope,
      pageIds: pages.map((p) => p.pageId as Id<"pages">),
      difficulty: args.difficulty,
      title,
      questions,
    });
  },
});

// A quiz on one library item, shared with the whole group (leaderboard).
export const createGroupQuiz = action({
  args: {
    itemId: v.id("groupItems"),
    count: v.number(),
    types: v.array(qType),
    difficulty: level,
  },
  handler: async (ctx, args): Promise<Id<"quizzes">> => {
    const notes = await ctx.runQuery(internal.generate.loadItemNotes, { itemId: args.itemId });
    if (notes.pages.length === 0) {
      throw new ConvexError("The AI is still reading this item. Try again in a minute.");
    }
    const questions = await writeQuestions(notes.pages, args);
    return await ctx.runMutation(internal.generate.saveQuiz, {
      projectId: notes.snapshotProjectId,
      groupId: notes.groupId,
      itemId: args.itemId,
      scope: "project",
      pageIds: notes.pages.map((p) => p.pageId as Id<"pages">),
      difficulty: args.difficulty,
      title: `Quiz: ${notes.title}`,
      questions,
    });
  },
});

export const saveQuiz = internalMutation({
  args: {
    projectId: v.id("projects"),
    groupId: v.optional(v.id("groups")),
    itemId: v.optional(v.id("groupItems")),
    scope,
    pageIds: v.array(v.id("pages")),
    difficulty: level,
    title: v.string(),
    questions: v.array(
      v.object({
        type: qType,
        question: v.string(),
        options: v.optional(v.array(v.string())),
        answer: v.string(),
        explanation: v.optional(v.string()),
        topic: v.string(),
        sourcePageId: v.optional(v.id("pages")),
      }),
    ),
  },
  handler: async (ctx, args) => {
    if (args.groupId) {
      const { userId } = await requireGroupPermission(ctx, args.groupId, "createQuiz");
      const item: Doc<"groupItems"> | null = args.itemId ? await ctx.db.get(args.itemId) : null;
      if (!item || item.groupId !== args.groupId || item.snapshotProjectId !== args.projectId) {
        throw new ConvexError("Item not found");
      }
      const quizId = await ctx.db.insert("quizzes", { ...args, createdBy: userId });
      await logActivity(ctx, {
        groupId: args.groupId,
        actorId: userId,
        kind: "quiz",
        detail: args.title,
        itemId: args.itemId,
        quizId,
      });
      return quizId;
    }
    const { userId } = await requireProject(ctx, args.projectId);
    return await ctx.db.insert("quizzes", { ...args, createdBy: userId });
  },
});
