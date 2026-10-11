import { query, mutation, MutationCtx, QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { A4, emptyPage, pageHashes, pageHeightUnits } from "./lib/pageData";
import { estimateTextHeight, markdownToPlain, paginateText } from "./lib/notes";
import { generateNKeysBetween } from "fractional-indexing";
import { requireUser, requireProject, requirePage } from "./helpers";
import { getExtraction } from "./indexing";
import { deletePageFromIndex } from "./rag";

// Background + geometry for a page, resolving its PDF source (memoised per call).
export function sourceResolver(ctx: QueryCtx) {
  const cache = new Map<
    string,
    Promise<{ url: string | null; name: string } | null>
  >();
  return (sourceId: Id<"sources"> | undefined) => {
    if (!sourceId) return Promise.resolve(null);
    let hit = cache.get(sourceId);
    if (!hit) {
      hit = ctx.db.get(sourceId).then(async (s) =>
        s ? { url: await ctx.storage.getUrl(s.storageId), name: s.name } : null,
      );
      cache.set(sourceId, hit);
    }
    return hit;
  };
}

export async function pageMeta(
  page: Doc<"pages">,
  resolve: ReturnType<typeof sourceResolver>,
) {
  const source = await resolve(page.sourceId);
  return {
    width: page.width ?? A4.width,
    height: page.height ?? A4.height,
    background: page.background ?? "blank",
    template: page.template,
    sourceId: page.sourceId,
    sourceUrl: source?.url ?? null,
    sourceName: source?.name ?? null,
    sourcePageIndex: page.sourcePageIndex,
    sourceHash: page.sourceHash,
  };
}

export const listForProject = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);
    const pages = await ctx.db
      .query("pages")
      .withIndex("by_project_order", (q) => q.eq("projectId", args.projectId))
      .take(500);
    const resolve = sourceResolver(ctx);
    return Promise.all(
      pages.map(async (p) => {
        const source = await resolve(p.sourceId);
        return {
          _id: p._id,
          title: p.title,
          order: p.order,
          updatedAt: p.updatedAt,
          background: p.background ?? "blank",
          sourceName: source?.name ?? null,
          sourceUrl: source?.url ?? null,
          sourcePageIndex: p.sourcePageIndex,
          thumbnailUrl: p.thumbnailId
            ? await ctx.storage.getUrl(p.thumbnailId)
            : null,
        };
      }),
    );
  },
});

export const get = query({
  args: { pageId: v.id("pages") },
  handler: async (ctx, args) => {
    const { page } = await requirePage(ctx, args.pageId);
    return {
      ...page,
      meta: await pageMeta(page, sourceResolver(ctx)),
      dataFileUrl: page.dataFileId
        ? await ctx.storage.getUrl(page.dataFileId)
        : null,
    };
  },
});

// Every page's content in order, for PDF export.
export const listContent = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);
    const pages = await ctx.db
      .query("pages")
      .withIndex("by_project_order", (q) => q.eq("projectId", args.projectId))
      .take(500);
    const resolve = sourceResolver(ctx);
    return Promise.all(
      pages.map(async (p) => ({
        _id: p._id,
        meta: await pageMeta(p, resolve),
        data: p.dataFileId ? null : (p.data ?? null),
        dataFileUrl: p.dataFileId ? await ctx.storage.getUrl(p.dataFileId) : null,
      })),
    );
  },
});

export const create = mutation({
  args: {
    projectId: v.id("projects"),
    order: v.string(),
    title: v.optional(v.string()),
    template: v.optional(
      v.union(v.literal("ruled"), v.literal("grid"), v.literal("dotted")),
    ),
  },
  handler: async (ctx, args) => {
    const { project } = await requireProject(ctx, args.projectId);
    const pageId = await ctx.db.insert("pages", {
      projectId: args.projectId,
      title: args.title ?? `Page ${project.pageCount + 1}`,
      order: args.order,
      data: emptyPage(),
      background: "blank",
      template: args.template,
      width: A4.width,
      height: A4.height,
      contentHash: "",
      inkHash: "",
      updatedAt: Date.now(),
    });
    await ctx.db.patch("projects", args.projectId, {
      pageCount: project.pageCount + 1,
      updatedAt: Date.now(),
    });
    return pageId;
  },
});

export const rename = mutation({
  args: { pageId: v.id("pages"), title: v.string() },
  handler: async (ctx, args) => {
    await requirePage(ctx, args.pageId);
    await ctx.db.patch("pages", args.pageId, {
      title: args.title.trim() || "Untitled page",
      updatedAt: Date.now(),
    });
  },
});

export const reorder = mutation({
  args: { pageId: v.id("pages"), order: v.string() },
  handler: async (ctx, args) => {
    await requirePage(ctx, args.pageId);
    await ctx.db.patch("pages", args.pageId, { order: args.order });
  },
});

export const remove = mutation({
  args: { pageId: v.id("pages") },
  handler: async (ctx, args) => {
    const { page, project } = await requirePage(ctx, args.pageId);
    if (page.dataFileId) await ctx.storage.delete(page.dataFileId);
    if (page.thumbnailId) await ctx.storage.delete(page.thumbnailId);
    if (page.imageId) await ctx.storage.delete(page.imageId);
    const extraction = await getExtraction(ctx, page._id);
    if (extraction) {
      if (extraction.jobId) await ctx.scheduler.cancel(extraction.jobId);
      await ctx.db.delete("pageExtractions", extraction._id);
    }
    await deletePageFromIndex(ctx, project._id, page._id);
    await ctx.db.delete("pages", args.pageId);
    await ctx.db.patch("projects", project._id, {
      pageCount: Math.max(0, project.pageCount - 1),
      updatedAt: Date.now(),
    });
  },
});

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

// Autosave (every ~1.5 s while editing). Persists content only; indexing is
// requested separately so active handwriting doesn't burn AI quota.
export const save = mutation({
  args: {
    pageId: v.id("pages"),
    data: v.optional(v.any()),
    dataFileId: v.optional(v.id("_storage")),
    contentHash: v.string(),
    inkHash: v.string(),
    typedText: v.string(),
    thumbnailId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    const { page, project } = await requirePage(ctx, args.pageId);
    // clean up replaced storage files
    if (args.thumbnailId && page.thumbnailId) {
      await ctx.storage.delete(page.thumbnailId);
    }
    if (page.dataFileId && (args.data !== undefined || args.dataFileId)) {
      await ctx.storage.delete(page.dataFileId);
    }
    await ctx.db.patch("pages", args.pageId, {
      data: args.dataFileId ? undefined : args.data,
      dataFileId: args.dataFileId,
      contentHash: args.contentHash,
      inkHash: args.inkHash,
      typedText: args.typedText.slice(0, 100_000),
      ...(args.thumbnailId ? { thumbnailId: args.thumbnailId } : {}),
      updatedAt: Date.now(),
    });
    const firstPage = await ctx.db
      .query("pages")
      .withIndex("by_project_order", (q) => q.eq("projectId", project._id))
      .first();
    await ctx.db.patch("projects", project._id, {
      updatedAt: Date.now(),
      // first page's thumbnail doubles as the project card thumbnail
      ...(args.thumbnailId && firstPage?._id === args.pageId
        ? { thumbnailId: args.thumbnailId }
        : {}),
    });
  },
});

// Inserts text (e.g. an AI summary) as new page(s) of typed text after
// `afterPageId`, splitting across pages when it doesn't fit on one.
// Typed text laid out on A4 pages (one text box each), placed between the
// `before` and `after` order keys. Used for "insert summary as a page" and
// for text files uploaded to a group.
export async function insertTextPages(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  title: string,
  markdown: string,
  before: string | null,
  after: string | null,
) {
  const fontSize = 20;
  const box = { x: 60, y: 70, w: 880 };
  const maxHeight = pageHeightUnits(A4.width, A4.height) - 140;
  const chunks = paginateText(markdownToPlain(markdown), box.w, fontSize, maxHeight);
  const orders = generateNKeysBetween(before, after, chunks.length);
  const ids: Id<"pages">[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const data = {
      v: 2 as const,
      strokes: [],
      texts: [
        {
          id: `t_ai_${Date.now().toString(36)}_${i}`,
          ...box,
          h: estimateTextHeight(chunks[i], box.w, fontSize),
          content: chunks[i],
          fontSize,
          color: "#1d1d1f",
        },
      ],
    };
    ids.push(
      await ctx.db.insert("pages", {
        projectId,
        title: chunks.length > 1 ? `${title} (${i + 1}/${chunks.length})` : title,
        order: orders[i],
        data,
        background: "blank",
        width: A4.width,
        height: A4.height,
        ...pageHashes(data, "blank"),
        updatedAt: Date.now(),
      }),
    );
  }
  return ids;
}

export const createFromText = mutation({
  args: {
    projectId: v.id("projects"),
    afterPageId: v.optional(v.id("pages")),
    title: v.string(),
    markdown: v.string(),
  },
  handler: async (ctx, args) => {
    const { project } = await requireProject(ctx, args.projectId);
    const pages = await ctx.db
      .query("pages")
      .withIndex("by_project_order", (q) => q.eq("projectId", args.projectId))
      .take(1000);
    const at = args.afterPageId ? pages.findIndex((p) => p._id === args.afterPageId) : -1;
    const before = at >= 0 ? pages[at].order : (pages[pages.length - 1]?.order ?? null);
    const after = at >= 0 ? (pages[at + 1]?.order ?? null) : null;
    const ids = await insertTextPages(ctx, args.projectId, args.title, args.markdown, before, after);
    await ctx.db.patch("projects", project._id, {
      pageCount: project.pageCount + ids.length,
      updatedAt: Date.now(),
    });
    return ids;
  },
});
