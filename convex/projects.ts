import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { requireUser, requireProject } from "./helpers";
import { getExtraction } from "./indexing";
import { deletePageFromIndex } from "./rag";

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const projects = await ctx.db
      .query("projects")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .order("desc")
      .take(200);
    // snapshots published to groups are read-only copies, not notebooks
    return Promise.all(
      projects.filter((p) => p.kind !== "snapshot").map(async (p) => ({
        ...p,
        thumbnailUrl: p.thumbnailId
          ? await ctx.storage.getUrl(p.thumbnailId)
          : null,
      })),
    );
  },
});

export const get = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const { project } = await requireProject(ctx, args.projectId);
    return project;
  },
});

export const create = mutation({
  args: { title: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const projectId = await ctx.db.insert("projects", {
      ownerId: userId,
      title: args.title.trim() || "Untitled project",
      pageCount: 1,
      updatedAt: Date.now(),
    });
    await ctx.db.insert("pages", {
      projectId,
      title: "Page 1",
      order: "a0",
      data: { strokes: [], texts: [] },
      contentHash: "",
      updatedAt: Date.now(),
    });
    return projectId;
  },
});

export const rename = mutation({
  args: { projectId: v.id("projects"), title: v.string() },
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);
    await ctx.db.patch("projects", args.projectId, {
      title: args.title.trim() || "Untitled project",
      updatedAt: Date.now(),
    });
  },
});

export const remove = mutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);
    const pages = await ctx.db
      .query("pages")
      .withIndex("by_project_order", (q) => q.eq("projectId", args.projectId))
      .take(1000);
    for (const page of pages) {
      if (page.dataFileId) await ctx.storage.delete(page.dataFileId);
      if (page.thumbnailId) await ctx.storage.delete(page.thumbnailId);
      if (page.imageId) await ctx.storage.delete(page.imageId);
      const extraction = await getExtraction(ctx, page._id);
      if (extraction) {
        if (extraction.jobId) await ctx.scheduler.cancel(extraction.jobId);
        await ctx.db.delete("pageExtractions", extraction._id);
      }
      await deletePageFromIndex(ctx, args.projectId, page._id);
      await ctx.db.delete("pages", page._id);
    }
    await ctx.db.delete("projects", args.projectId);
  },
});
