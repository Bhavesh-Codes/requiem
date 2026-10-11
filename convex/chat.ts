import {
  query,
  mutation,
  internalAction,
  internalQuery,
} from "./_generated/server";
import { components, internal } from "./_generated/api";
import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import {
  Agent,
  createThread,
  saveMessage,
  listUIMessages,
  syncStreams,
  vStreamArgs,
} from "@convex-dev/agent";
import { embed } from "ai";
import { requireProject, requireUser } from "./helpers";
import {
  primaryTextModel,
  withTextModel,
  isRateLimit,
  geminiEmbedding,
  embeddingOptions,
} from "./ai/models";
import { groundedInstructions, NOT_IN_NOTES, EXPLAIN_GUIDE } from "./ai/prompts";
import { rag, SCORE_LOW, SCORE_HIGH, TOP_K } from "./rag";

const tutor = new Agent(components.agent, {
  name: "Study assistant",
  languageModel: primaryTextModel(),
});

const scopeValidator = v.union(v.literal("page"), v.literal("project"));
// "explain": the same grounded pipeline, answered as a simpler explanation
const modeValidator = v.optional(v.union(v.literal("ask"), v.literal("explain")));

export const getThread = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const { project } = await requireProject(ctx, args.projectId);
    return project.chatThreadId ?? null;
  },
});

export const listMessages = query({
  args: {
    threadId: v.string(),
    projectId: v.id("projects"),
    paginationOpts: paginationOptsValidator,
    streamArgs: vStreamArgs,
  },
  handler: async (ctx, args) => {
    const { project } = await requireProject(ctx, args.projectId);
    if (project.chatThreadId !== args.threadId) throw new Error("Not found");
    const paginated = await listUIMessages(ctx, components.agent, args);
    const streams = await syncStreams(ctx, components.agent, args);
    return { ...paginated, streams };
  },
});

export const send = mutation({
  args: {
    projectId: v.id("projects"),
    prompt: v.string(),
    scope: scopeValidator,
    pageId: v.optional(v.id("pages")),
    mode: modeValidator,
  },
  handler: async (ctx, args) => {
    const { userId, project } = await requireProject(ctx, args.projectId);
    const prompt = args.prompt.trim();
    if (!prompt) return null;
    let threadId = project.chatThreadId;
    if (!threadId) {
      threadId = await createThread(ctx, components.agent, {
        userId,
        title: project.title,
      });
      await ctx.db.patch("projects", project._id, { chatThreadId: threadId });
    }
    if (args.pageId) {
      const page = await ctx.db.get(args.pageId);
      if (!page || page.projectId !== project._id) throw new Error("Not found");
    }
    const { messageId } = await saveMessage(ctx, components.agent, {
      threadId,
      userId,
      prompt: args.mode === "explain" ? `Explain: ${prompt}` : prompt,
    });
    await ctx.scheduler.runAfter(0, internal.chat.answer, {
      threadId,
      promptMessageId: messageId,
      prompt,
      projectId: project._id,
      scope: args.scope,
      pageId: args.pageId,
      mode: args.mode,
    });
    return threadId;
  },
});

export const clearHistory = mutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const { project } = await requireProject(ctx, args.projectId);
    // a fresh thread is created on the next question
    await ctx.db.patch("projects", project._id, { chatThreadId: undefined });
  },
});

// Pages of a project in order, with their extracted text (for numbering + page scope).
export const getProjectContext = internalQuery({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const pages = await ctx.db
      .query("pages")
      .withIndex("by_project_order", (q) => q.eq("projectId", args.projectId))
      .take(500);
    return Promise.all(
      pages.map(async (p, i) => {
        const extraction = await ctx.db
          .query("pageExtractions")
          .withIndex("by_page", (q) => q.eq("pageId", p._id))
          .unique();
        return {
          pageId: p._id as string,
          number: i + 1,
          title: p.title,
          text: extraction?.status === "done" ? extraction.text : "",
        };
      }),
    );
  },
});

export const answer = internalAction({
  args: {
    threadId: v.string(),
    promptMessageId: v.string(),
    prompt: v.string(),
    projectId: v.id("projects"),
    scope: scopeValidator,
    pageId: v.optional(v.id("pages")),
    mode: modeValidator,
  },
  handler: async (ctx, args) => {
    const pages = await ctx.runQuery(internal.chat.getProjectContext, {
      projectId: args.projectId,
    });
    const byId = new Map(pages.map((p) => [p.pageId, p]));

    const reply = async (text: string) => {
      await saveMessage(ctx, components.agent, {
        threadId: args.threadId,
        promptMessageId: args.promptMessageId,
        message: { role: "assistant", content: text },
      });
    };

    let notes = "";
    let borderline = false;

    if (args.scope === "page") {
      // A page is small: send its full text, no retrieval or threshold.
      const page = args.pageId ? byId.get(args.pageId) : undefined;
      if (!page || !page.text) {
        await reply(
          "This page hasn't been indexed yet, so I can't read it. Use **Index now** in the page status, then ask again.",
        );
        return null;
      }
      notes = `[Page ${page.number}] ${page.title}\n${page.text}`;
    } else {
      let found;
      try {
        const { embedding } = await embed({
          model: geminiEmbedding(),
          value: args.prompt,
          providerOptions: embeddingOptions("RETRIEVAL_QUERY"),
        });
        found = await rag.search(ctx, {
          namespace: args.projectId,
          query: embedding,
          limit: TOP_K,
        });
      } catch (err) {
        // without this the chat would wait forever for a reply
        console.error("retrieval failed", err);
        await reply(
          isRateLimit(err)
            ? "The AI is rate-limited right now. Please try again in a minute."
            : "Something went wrong while searching your notes. Please try again.",
        );
        return null;
      }
      const { results, entries } = found;
      const top = results[0]?.score ?? 0;
      console.log(
        `retrieval top=${top.toFixed(3)} results=${results.length} q="${args.prompt.slice(0, 60)}"`,
      );
      if (top < SCORE_LOW) {
        await reply(NOT_IN_NOTES);
        return null;
      }
      borderline = top < SCORE_HIGH;
      // Group chunks by page, labelled with the page's current number.
      const grouped = new Map<string, string[]>();
      for (const r of results) {
        const entry = entries.find((e) => e.entryId === r.entryId);
        const pageId = entry?.metadata?.pageId;
        if (!pageId || !byId.has(pageId)) continue;
        const list = grouped.get(pageId) ?? [];
        list.push(r.content.map((c) => c.text).join("\n"));
        grouped.set(pageId, list);
      }
      notes = [...grouped.entries()]
        .map(([pageId, chunks]) => {
          const page = byId.get(pageId)!;
          return `[Page ${page.number}] ${page.title}\n${chunks.join("\n...\n")}`;
        })
        .join("\n\n---\n\n");
      if (!notes) {
        await reply(NOT_IN_NOTES);
        return null;
      }
    }

    try {
      await withTextModel(async ({ model, providerOptions }) => {
        const result = await tutor.streamText(
          ctx,
          { threadId: args.threadId },
          {
            promptMessageId: args.promptMessageId,
            // explicit, so the question is sent even with no history context
            prompt: args.prompt,
            instructions: groundedInstructions(
              notes,
              borderline,
              args.mode === "explain" ? EXPLAIN_GUIDE : undefined,
            ),
            model,
            providerOptions,
          },
          {
            saveStreamDeltas: true,
            // Earlier answers can mention other pages; a page-scope answer
            // must not see them, or it leaks content from outside the page.
            contextOptions: { recentMessages: args.scope === "page" ? 0 : 4 },
          },
        );
        await result.consumeStream();
        // surface provider errors that consumeStream swallows
        await result.text;
      });
    } catch (err) {
      console.error("answer failed", err);
      await reply(
        isRateLimit(err)
          ? "The AI is rate-limited right now. Please try again in a minute."
          : "Something went wrong while answering. Please try again.",
      );
    }
    return null;
  },
});
