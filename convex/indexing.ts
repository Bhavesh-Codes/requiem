import {
  query,
  mutation,
  internalQuery,
  internalMutation,
  QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { Id } from "./_generated/dataModel";
import { requirePage } from "./helpers";

// Hashes are "" for an empty page / a page without handwriting.

const INDEX_DEBOUNCE_MS = 2000;

export async function getExtraction(ctx: QueryCtx, pageId: Id<"pages">) {
  return await ctx.db
    .query("pageExtractions")
    .withIndex("by_page", (q) => q.eq("pageId", pageId))
    .unique();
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
    return {
      state,
      error: extraction?.error ?? null,
      // Vision OCR only needs a new image when the handwriting itself changed
      needsImage:
        !!page.strokesHash && extraction?.strokesHash !== page.strokesHash,
      ocrStrokesHash: extraction?.strokesHash ?? null,
      text: extraction?.status === "done" ? extraction.text : null,
      topics: extraction?.topics ?? [],
    };
  },
});

// Called on page idle, page switch, or "Index now".
export const request = mutation({
  args: {
    pageId: v.id("pages"),
    image: v.optional(
      v.object({ id: v.id("_storage"), strokesHash: v.string() }),
    ),
  },
  handler: async (ctx, args) => {
    const { page, project } = await requirePage(ctx, args.pageId);
    if (args.image) {
      if (page.imageId) await ctx.storage.delete(page.imageId);
      await ctx.db.patch("pages", page._id, {
        imageId: args.image.id,
        imageStrokesHash: args.image.strokesHash,
      });
    }
    const extraction = await getExtraction(ctx, page._id);
    if (
      extraction?.status === "done" &&
      extraction.contentHash === page.contentHash
    ) {
      return; // already current: zero AI calls
    }
    if (!extraction && page.contentHash === "") return;
    // Server-side debounce: a newer request replaces the pending job.
    if (extraction?.jobId) await ctx.scheduler.cancel(extraction.jobId);
    const jobId = await ctx.scheduler.runAfter(
      INDEX_DEBOUNCE_MS,
      internal.extraction.indexPage,
      { pageId: page._id },
    );
    if (extraction) {
      await ctx.db.patch("pageExtractions", extraction._id, {
        status: "pending",
        error: undefined,
        jobId,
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
      });
    }
  },
});

// --- internal: used by the extraction action -------------------------------

export const getState = internalQuery({
  args: { pageId: v.id("pages") },
  handler: async (ctx, args) => {
    const page = await ctx.db.get(args.pageId);
    if (!page) return null;
    const extraction = await getExtraction(ctx, page._id);
    return {
      projectId: page.projectId,
      title: page.title,
      contentHash: page.contentHash,
      strokesHash: page.strokesHash ?? "",
      typedText: page.typedText ?? "",
      imageUrl: page.imageId ? await ctx.storage.getUrl(page.imageId) : null,
      imageStrokesHash: page.imageStrokesHash ?? null,
      extraction: extraction
        ? {
            strokesHash: extraction.strokesHash ?? null,
            ocrText: extraction.ocrText ?? "",
            ocrTopics: extraction.topics,
          }
        : null,
    };
  },
});

export const finish = internalMutation({
  args: {
    pageId: v.id("pages"),
    text: v.string(),
    ocrText: v.string(),
    topics: v.array(v.string()),
    contentHash: v.string(),
    strokesHash: v.string(),
  },
  handler: async (ctx, args) => {
    const extraction = await getExtraction(ctx, args.pageId);
    if (!extraction) return;
    await ctx.db.patch("pageExtractions", extraction._id, {
      text: args.text,
      ocrText: args.ocrText,
      topics: args.topics,
      contentHash: args.contentHash,
      strokesHash: args.strokesHash,
      status: "done",
      error: undefined,
      jobId: undefined,
    });
  },
});

export const fail = internalMutation({
  args: { pageId: v.id("pages"), error: v.string() },
  handler: async (ctx, args) => {
    const extraction = await getExtraction(ctx, args.pageId);
    if (!extraction) return;
    await ctx.db.patch("pageExtractions", extraction._id, {
      status: "failed",
      error: args.error,
      jobId: undefined,
    });
  },
});
