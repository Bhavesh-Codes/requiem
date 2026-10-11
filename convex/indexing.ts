import {
  query,
  mutation,
  internalQuery,
  internalMutation,
  QueryCtx,
  MutationCtx,
} from "./_generated/server";
import { components, internal } from "./_generated/api";
import { v } from "convex/values";
import { Id } from "./_generated/dataModel";
import { Workpool } from "@convex-dev/workpool";
import { requirePage } from "./helpers";

// Hashes are "" for an empty page / a page without OCR'd ink.

const INDEX_DEBOUNCE_MS = 2000;

// At most two pages index at once; rate-limited runs retry with backoff,
// so a 100-page PDF trickles through instead of tripping free-tier limits.
export const indexPool = new Workpool(components.indexPool, {
  maxParallelism: 2,
  defaultRetryBehavior: { maxAttempts: 5, initialBackoffMs: 20_000, base: 2 },
});

export async function getExtraction(ctx: QueryCtx, pageId: Id<"pages">) {
  return await ctx.db
    .query("pageExtractions")
    .withIndex("by_page", (q) => q.eq("pageId", pageId))
    .unique();
}

export async function enqueueIndex(ctx: MutationCtx, pageId: Id<"pages">) {
  await indexPool.enqueueAction(
    ctx,
    internal.extraction.indexPage,
    { pageId },
    { retry: true },
  );
}

// Whether the AI's view of the page is current. Drives the status chip and
// tells the client whether a fresh OCR image is needed.
export const status = query({
  args: { pageId: v.id("pages") },
  handler: async (ctx, args) => {
    const { page } = await requirePage(ctx, args.pageId);
    const extraction = await getExtraction(ctx, page._id);
    const current =
      extraction?.status === "done" &&
      extraction.contentHash === page.contentHash;
    let state: "empty" | "stale" | "indexing" | "indexed" | "failed";
    if (extraction?.status === "pending") state = "indexing";
    else if (page.contentHash === "" && (!extraction || current)) state = "empty";
    else if (current) state = "indexed";
    else if (extraction?.status === "failed") state = "failed";
    else state = "stale";
    const inkHash = page.inkHash ?? "";
    return {
      state,
      error: extraction?.error ?? null,
      // OCR only needs a new image when the OCR'd ink itself changed
      needsImage: !!inkHash && extraction?.inkHash !== inkHash,
      ocrInkHash: extraction?.inkHash ?? null,
      requestedAt: extraction?.requestedAt ?? null,
      text: extraction?.status === "done" ? extraction.text : null,
      sourceText: extraction?.sourceText ?? null,
      annotationText: extraction?.annotationText ?? null,
      method: extraction?.method ?? null,
      topics: extraction?.topics ?? [],
    };
  },
});

// Called on page idle, page switch, or "Index now".
export const request = mutation({
  args: {
    pageId: v.id("pages"),
    image: v.optional(v.object({ id: v.id("_storage"), inkHash: v.string() })),
    highlightText: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { page, project } = await requirePage(ctx, args.pageId);
    const patch: Record<string, unknown> = {};
    if (args.image) {
      if (page.imageId) await ctx.storage.delete(page.imageId);
      patch.imageId = args.image.id;
      patch.imageStrokesHash = args.image.inkHash;
    }
    if (args.highlightText !== undefined) {
      patch.highlightText = args.highlightText.slice(0, 20_000);
    }
    if (Object.keys(patch).length) await ctx.db.patch("pages", page._id, patch);

    const extraction = await getExtraction(ctx, page._id);
    if (
      extraction?.status === "done" &&
      extraction.contentHash === page.contentHash
    ) {
      return; // already current: zero AI calls
    }
    if (!extraction && page.contentHash === "") return;
    // Server-side debounce: a newer request replaces the pending one.
    if (extraction?.jobId) await ctx.scheduler.cancel(extraction.jobId);
    const jobId = await ctx.scheduler.runAfter(
      INDEX_DEBOUNCE_MS,
      internal.indexing.enqueue,
      { pageId: page._id },
    );
    if (extraction) {
      await ctx.db.patch("pageExtractions", extraction._id, {
        status: "pending",
        error: undefined,
        jobId,
        requestedAt: Date.now(),
      });
    } else {
      await ctx.db.insert("pageExtractions", {
        pageId: page._id,
        projectId: project._id,
        text: "",
        topics: [],
        contentHash: "",
        status: "pending",
        jobId,
        requestedAt: Date.now(),
      });
    }
  },
});

export const enqueue = internalMutation({
  args: { pageId: v.id("pages") },
  handler: async (ctx, args) => {
    const extraction = await getExtraction(ctx, args.pageId);
    if (extraction) {
      await ctx.db.patch("pageExtractions", extraction._id, { jobId: undefined });
    }
    await enqueueIndex(ctx, args.pageId);
  },
});

// --- internal: used by the extraction action -------------------------------

export const getState = internalQuery({
  args: { pageId: v.id("pages") },
  handler: async (ctx, args) => {
    const page = await ctx.db.get(args.pageId);
    if (!page) return null;
    const extraction = await getExtraction(ctx, page._id);
    const source = page.sourceId ? await ctx.db.get(page.sourceId) : null;
    const project = await ctx.db.get(page.projectId);
    return {
      projectId: page.projectId,
      // group copies are searched through the group's index, not their own
      isSnapshot: project?.kind === "snapshot",
      title: page.title,
      background: page.background ?? "blank",
      sourceName: source?.name ?? null,
      sourcePageIndex: page.sourcePageIndex ?? 0,
      sourceHash: page.sourceHash ?? null,
      sourceImageUrl: page.sourceImageId
        ? await ctx.storage.getUrl(page.sourceImageId)
        : null,
      contentHash: page.contentHash,
      inkHash: page.inkHash ?? "",
      typedText: page.typedText ?? "",
      highlightText: page.highlightText ?? "",
      imageUrl: page.imageId ? await ctx.storage.getUrl(page.imageId) : null,
      imageInkHash: page.imageStrokesHash ?? null,
      extraction: extraction
        ? {
            sourceHash: extraction.sourceHash ?? null,
            sourceText: extraction.sourceText ?? null,
            method: extraction.method ?? null,
            inkHash: extraction.inkHash ?? null,
            ocrText: extraction.ocrText ?? "",
            topics: extraction.topics,
          }
        : null,
    };
  },
});

export const finish = internalMutation({
  args: {
    pageId: v.id("pages"),
    text: v.string(),
    sourceText: v.optional(v.string()),
    method: v.optional(v.union(v.literal("textlayer"), v.literal("vision"))),
    sourceHash: v.optional(v.string()),
    annotationText: v.string(),
    ocrText: v.string(),
    topics: v.array(v.string()),
    contentHash: v.string(),
    inkHash: v.string(),
  },
  handler: async (ctx, args) => {
    const extraction = await getExtraction(ctx, args.pageId);
    if (!extraction) return;
    await ctx.db.patch("pageExtractions", extraction._id, {
      text: args.text,
      sourceText: args.sourceText,
      method: args.method,
      sourceHash: args.sourceHash,
      annotationText: args.annotationText,
      ocrText: args.ocrText,
      topics: args.topics,
      contentHash: args.contentHash,
      inkHash: args.inkHash,
      status: "done",
      error: undefined,
      jobId: undefined,
    });
    // A page uploaded into a group: add it to the group's index once its
    // item is live (approval indexes whatever is ready at that point).
    const page = await ctx.db.get(args.pageId);
    const item = page
      ? await ctx.db
          .query("groupItems")
          .withIndex("by_snapshot", (q) => q.eq("snapshotProjectId", page.projectId))
          .first()
      : null;
    if (item?.status === "approved") {
      await indexPool.enqueueAction(
        ctx,
        internal.groupIndex.indexItem,
        { itemId: item._id, pageId: args.pageId },
        { retry: true },
      );
    }
  },
});

export const fail = internalMutation({
  args: {
    pageId: v.id("pages"),
    error: v.string(),
    // still retrying (rate limit): keep showing "reading"
    retrying: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const extraction = await getExtraction(ctx, args.pageId);
    if (!extraction) return;
    await ctx.db.patch("pageExtractions", extraction._id, {
      status: args.retrying ? "pending" : "failed",
      error: args.error,
      jobId: undefined,
    });
  },
});
