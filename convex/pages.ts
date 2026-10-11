import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { requireUser, requireProject, requirePage } from "./helpers";

export const listForProject = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);
    const pages = await ctx.db
      .query("pages")
      .withIndex("by_project_order", (q) => q.eq("projectId", args.projectId))
      .take(500);
    return Promise.all(
      pages.map(async (p) => ({
        _id: p._id,
        title: p.title,
        order: p.order,
        updatedAt: p.updatedAt,
        thumbnailUrl: p.thumbnailId
          ? await ctx.storage.getUrl(p.thumbnailId)
          : null,
      })),
    );
  },
});

export const get = query({
  args: { pageId: v.id("pages") },
  handler: async (ctx, args) => {
    const { page } = await requirePage(ctx, args.pageId);
    return {
      ...page,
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
    return Promise.all(
      pages.map(async (p) => ({
        _id: p._id,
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
  },
  handler: async (ctx, args) => {
    const { project } = await requireProject(ctx, args.projectId);
    const pageId = await ctx.db.insert("pages", {
      projectId: args.projectId,
      title: args.title ?? `Page ${project.pageCount + 1}`,
      order: args.order,
      data: { strokes: [], texts: [] },
      contentHash: "",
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
    const extraction = await ctx.db
      .query("pageExtractions")
      .withIndex("by_page", (q) => q.eq("pageId", page._id))
      .unique();
    if (extraction) await ctx.db.delete("pageExtractions", extraction._id);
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

export const save = mutation({
  args: {
    pageId: v.id("pages"),
    data: v.optional(v.any()),
    dataFileId: v.optional(v.id("_storage")),
    contentHash: v.string(),
    thumbnailId: v.optional(v.id("_storage")),
    imageId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    const { page, project } = await requirePage(ctx, args.pageId);
    // clean up replaced storage files
    if (args.thumbnailId && page.thumbnailId) {
      await ctx.storage.delete(page.thumbnailId);
    }
    if (args.imageId && page.imageId) {
      await ctx.storage.delete(page.imageId);
    }
    if (page.dataFileId && (args.data !== undefined || args.dataFileId)) {
      await ctx.storage.delete(page.dataFileId);
    }
    await ctx.db.patch("pages", args.pageId, {
      data: args.dataFileId ? undefined : args.data,
      dataFileId: args.dataFileId,
      contentHash: args.contentHash,
      ...(args.thumbnailId ? { thumbnailId: args.thumbnailId } : {}),
      ...(args.imageId ? { imageId: args.imageId } : {}),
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
