import { internalAction, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { embedMany } from "ai";
import { geminiEmbedding, embeddingOptions } from "./ai/models";
import { rag, chunkPageText } from "./rag";
import { groupNamespace, groupEntryKey } from "./groupItems";

// An approved item's snapshot pages with the text already extracted for
// them. Members' own projects (forks) are never read here.
export const itemForIndex = internalQuery({
  args: { itemId: v.id("groupItems") },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.itemId);
    if (!item || item.status !== "approved") return null;
    const pages = await ctx.db
      .query("pages")
      .withIndex("by_project_order", (q) => q.eq("projectId", item.snapshotProjectId))
      .take(1000);
    return {
      groupId: item.groupId,
      title: item.title,
      pages: await Promise.all(
        pages.map(async (p, i) => {
          const e = await ctx.db
            .query("pageExtractions")
            .withIndex("by_page", (q) => q.eq("pageId", p._id))
            .unique();
          return {
            pageId: p._id,
            number: i + 1,
            text: e?.status === "done" ? e.text : "",
            topics: e?.topics ?? [],
          };
        }),
      ),
    };
  },
});

// Embedding calls only: the text comes from existing extractions.
export const indexItem = internalAction({
  args: { itemId: v.id("groupItems") },
  handler: async (ctx, args) => {
    const item = await ctx.runQuery(internal.groupIndex.itemForIndex, { itemId: args.itemId });
    if (!item) return null;
    for (const page of item.pages) {
      if (!page.text.trim()) continue;
      const header = `${item.title}, page ${page.number}${
        page.topics.length ? ` (topics: ${page.topics.join(", ")})` : ""
      }`;
      const chunks = chunkPageText(page.text).map((c) => `${header}\n${c}`);
      const { embeddings } = await embedMany({
        model: geminiEmbedding(),
        values: chunks,
        providerOptions: embeddingOptions("RETRIEVAL_DOCUMENT"),
      });
      await rag.add(ctx, {
        namespace: groupNamespace(item.groupId),
        key: groupEntryKey(args.itemId, page.pageId),
        title: `${item.title} · page ${page.number}`,
        metadata: { pageId: page.pageId, itemId: args.itemId },
        chunks: chunks.map((c, i) => ({ text: c, embedding: embeddings[i] })),
      });
    }
    return null;
  },
});
