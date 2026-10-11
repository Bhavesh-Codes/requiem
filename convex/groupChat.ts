import { query, mutation, internalAction, internalQuery } from "./_generated/server";
import { components, internal } from "./_generated/api";
import { v, ConvexError } from "convex/values";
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
import { requireGroupRole } from "./helpers";
import {
  primaryTextModel,
  withTextModel,
  isRateLimit,
  geminiEmbedding,
  embeddingOptions,
} from "./ai/models";
import { groupLibraryInstructions, NOT_IN_LIBRARY } from "./ai/prompts";
import { rag, SCORE_LOW, SCORE_HIGH, TOP_K } from "./rag";
import { groupNamespace } from "./groupItems";

const librarian = new Agent(components.agent, {
  name: "Group library assistant",
  languageModel: primaryTextModel(),
});

export const getThread = query({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    const { userId } = await requireGroupRole(ctx, args.groupId, "member");
    const row = await ctx.db
      .query("groupThreads")
      .withIndex("by_group_and_user", (q) => q.eq("groupId", args.groupId).eq("userId", userId))
      .unique();
    return row?.threadId ?? null;
  },
});

export const listMessages = query({
  args: {
    threadId: v.string(),
    groupId: v.id("groups"),
    paginationOpts: paginationOptsValidator,
    streamArgs: vStreamArgs,
  },
  handler: async (ctx, args) => {
    const { userId } = await requireGroupRole(ctx, args.groupId, "member");
    const row = await ctx.db
      .query("groupThreads")
      .withIndex("by_group_and_user", (q) => q.eq("groupId", args.groupId).eq("userId", userId))
      .unique();
    if (row?.threadId !== args.threadId) throw new ConvexError("Not found");
    const paginated = await listUIMessages(ctx, components.agent, args);
    const streams = await syncStreams(ctx, components.agent, args);
    return { ...paginated, streams };
  },
});

export const send = mutation({
  args: { groupId: v.id("groups"), prompt: v.string() },
  handler: async (ctx, args) => {
    const { userId, group } = await requireGroupRole(ctx, args.groupId, "member");
    const prompt = args.prompt.trim();
    if (!prompt) return null;
    let row = await ctx.db
      .query("groupThreads")
      .withIndex("by_group_and_user", (q) => q.eq("groupId", args.groupId).eq("userId", userId))
      .unique();
    if (!row) {
      const threadId = await createThread(ctx, components.agent, {
        userId,
        title: `${group.name} library`,
      });
      const id = await ctx.db.insert("groupThreads", { groupId: args.groupId, userId, threadId });
      row = (await ctx.db.get(id))!;
    }
    const { messageId } = await saveMessage(ctx, components.agent, {
      threadId: row.threadId,
      userId,
      prompt,
    });
    // authorised above; the scheduled action runs without a user identity
    await ctx.scheduler.runAfter(0, internal.groupChat.answer, {
      threadId: row.threadId,
      promptMessageId: messageId,
      prompt,
      groupId: args.groupId,
    });
    return row.threadId;
  },
});

export const clearHistory = mutation({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    const { userId } = await requireGroupRole(ctx, args.groupId, "member");
    const row = await ctx.db
      .query("groupThreads")
      .withIndex("by_group_and_user", (q) => q.eq("groupId", args.groupId).eq("userId", userId))
      .unique();
    if (row) await ctx.db.delete("groupThreads", row._id);
  },
});

// Approved items with page numbers, to label retrieved chunks.
export const libraryIndex = internalQuery({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    const items = await ctx.db
      .query("groupItems")
      .withIndex("by_group_and_status", (q) => q.eq("groupId", args.groupId).eq("status", "approved"))
      .take(500);
    const pages: Record<string, { itemId: string; title: string; number: number }> = {};
    for (const item of items) {
      const ps = await ctx.db
        .query("pages")
        .withIndex("by_project_order", (q) => q.eq("projectId", item.snapshotProjectId))
        .take(1000);
      ps.forEach((p, i) => {
        pages[p._id] = { itemId: item._id, title: item.title, number: i + 1 };
      });
    }
    return pages;
  },
});

export const answer = internalAction({
  args: {
    threadId: v.string(),
    promptMessageId: v.string(),
    prompt: v.string(),
    groupId: v.id("groups"),
  },
  handler: async (ctx, args) => {
    const reply = async (text: string) => {
      await saveMessage(ctx, components.agent, {
        threadId: args.threadId,
        promptMessageId: args.promptMessageId,
        message: { role: "assistant", content: text },
      });
    };
    const library = await ctx.runQuery(internal.groupChat.libraryIndex, { groupId: args.groupId });
    const { embedding } = await embed({
      model: geminiEmbedding(),
      value: args.prompt,
      providerOptions: embeddingOptions("RETRIEVAL_QUERY"),
    });
    const { results, entries } = await rag.search(ctx, {
      namespace: groupNamespace(args.groupId),
      query: embedding,
      limit: TOP_K,
    });
    const top = results[0]?.score ?? 0;
    console.log(`group retrieval top=${top.toFixed(3)} q="${args.prompt.slice(0, 60)}"`);
    if (top < SCORE_LOW) {
      await reply(NOT_IN_LIBRARY);
      return null;
    }
    const grouped = new Map<string, string[]>();
    for (const r of results) {
      const pageId = entries.find((e) => e.entryId === r.entryId)?.metadata?.pageId;
      // only pages of currently approved items (removed items drop out at once)
      if (!pageId || !library[pageId]) continue;
      const list = grouped.get(pageId) ?? [];
      list.push(r.content.map((c) => c.text).join("\n"));
      grouped.set(pageId, list);
    }
    if (grouped.size === 0) {
      await reply(NOT_IN_LIBRARY);
      return null;
    }
    const notes = [...grouped.entries()]
      .map(([pageId, chunks]) => {
        const p = library[pageId];
        return `[Page ${p.number} · ${p.title}]\n${chunks.join("\n...\n")}`;
      })
      .join("\n\n---\n\n");
    try {
      await withTextModel(async ({ model, providerOptions }) => {
        const result = await librarian.streamText(
          ctx,
          { threadId: args.threadId },
          {
            promptMessageId: args.promptMessageId,
            prompt: args.prompt,
            instructions: groupLibraryInstructions(notes, top < SCORE_HIGH),
            model,
            providerOptions,
          },
          { saveStreamDeltas: true, contextOptions: { recentMessages: 4 } },
        );
        await result.consumeStream();
        await result.text;
      });
    } catch (err) {
      console.error("group answer failed", err);
      await reply(
        isRateLimit(err)
          ? "The AI is rate-limited right now. Please try again in a minute."
          : "Something went wrong while answering. Please try again.",
      );
    }
    return null;
  },
});
