import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { Id } from "./_generated/dataModel";
import { requireProject, requirePage, requireUser } from "./helpers";
import { emptyPage, pageHashes } from "./lib/pageData";
import { enqueueIndex, getExtraction } from "./indexing";

export const MAX_PDF_BYTES = 25 * 1024 * 1024;
export const MAX_PDF_PAGES = 100;

// A file this user already uploaded with the same content, so the browser
// can skip the upload and the file is stored once.
export const findReusable = query({
  args: { sha256: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const matches = await ctx.db
      .query("sources")
      .withIndex("by_sha256", (q) => q.eq("sha256", args.sha256))
      .take(20);
    for (const s of matches) {
      const project = await ctx.db.get(s.projectId);
      if (project?.ownerId === userId) return s.storageId;
    }
    return null;
  },
});

export const importPdf = mutation({
  args: {
    projectId: v.id("projects"),
    name: v.string(),
    storageId: v.id("_storage"),
    sha256: v.string(),
    // fractional-indexing keys for the new pages, in PDF order
    orders: v.array(v.string()),
    pages: v.array(
      v.object({
        width: v.number(),
        height: v.number(),
        // text layer; null for scanned pages (OCR'd from an uploaded image)
        text: v.union(v.string(), v.null()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const { userId, project } = await requireProject(ctx, args.projectId);
    const n = args.pages.length;
    if (n === 0 || n > MAX_PDF_PAGES) {
      throw new Error(`A PDF can have at most ${MAX_PDF_PAGES} pages.`);
    }
    if (args.orders.length !== n) throw new Error("Bad page order keys");
    const file = await ctx.db.system.get("_storage", args.storageId);
    if (!file) throw new Error("Upload not found");
    if (file.size > MAX_PDF_BYTES) {
      await ctx.storage.delete(args.storageId);
      throw new Error("PDFs can be at most 25 MB.");
    }
    // Uploaded by someone else? Only accept files this user owns or just uploaded.
    const reused = await ctx.db
      .query("sources")
      .withIndex("by_sha256", (q) => q.eq("sha256", args.sha256))
      .take(20);
    let reusingExisting = false;
    for (const s of reused) {
      if (s.storageId !== args.storageId) continue;
      const owner = await ctx.db.get(s.projectId);
      if (owner?.ownerId !== userId) throw new Error("Not allowed");
      reusingExisting = true;
    }
    if (!reusingExisting && file.contentType && file.contentType !== "application/pdf") {
      await ctx.storage.delete(args.storageId);
      throw new Error("Only PDF files can be imported.");
    }

    const name = args.name.trim().slice(0, 200) || "document.pdf";
    const sourceId = await ctx.db.insert("sources", {
      projectId: project._id,
      name,
      storageId: args.storageId,
      sha256: args.sha256,
      pageCount: n,
      kind: "pdf",
      status: "ready",
    });
    const base = name.replace(/\.pdf$/i, "");
    const pageIds: Id<"pages">[] = [];
    const needImages: number[] = [];
    for (let i = 0; i < n; i++) {
      const p = args.pages[i];
      const sourceHash = `${args.sha256}:${i}`;
      const data = emptyPage();
      const pageId = await ctx.db.insert("pages", {
        projectId: project._id,
        title: n === 1 ? base : `${base} p.${i + 1}`,
        order: args.orders[i],
        data,
        background: "pdf",
        sourceId,
        sourcePageIndex: i,
        sourceHash,
        width: p.width,
        height: p.height,
        ...pageHashes(data, "pdf", sourceHash),
        updatedAt: Date.now(),
      });
      pageIds.push(pageId);
      const hasText = p.text !== null && p.text.replace(/\s/g, "").length > 0;
      await ctx.db.insert("pageExtractions", {
        pageId,
        projectId: project._id,
        text: "",
        topics: [],
        contentHash: "",
        status: "pending",
        requestedAt: Date.now(),
        ...(hasText
          ? { sourceText: p.text!.slice(0, 200_000), method: "textlayer" as const, sourceHash }
          : { method: "vision" as const }),
      });
      if (hasText) await enqueueIndex(ctx, pageId);
      else needImages.push(i);
    }
    await ctx.db.patch("projects", project._id, {
      pageCount: project.pageCount + n,
      updatedAt: Date.now(),
    });
    // pages the browser must render and upload for OCR (scanned pages)
    return { sourceId, pageIds, needImages };
  },
});

// A scanned PDF page's render, uploaded by the browser; starts its OCR.
export const setScannedImage = mutation({
  args: { pageId: v.id("pages"), imageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const { page } = await requirePage(ctx, args.pageId);
    if (page.background !== "pdf") throw new Error("Not a PDF page");
    if (page.sourceImageId) await ctx.storage.delete(page.sourceImageId);
    await ctx.db.patch("pages", page._id, { sourceImageId: args.imageId });
    await enqueueIndex(ctx, page._id);
  },
});

// Indexing progress per PDF ("Indexed 12/40").
export const listForProject = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);
    const sources = await ctx.db
      .query("sources")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .take(50);
    if (sources.length === 0) return [];
    const pages = await ctx.db
      .query("pages")
      .withIndex("by_project_order", (q) => q.eq("projectId", args.projectId))
      .take(1000);
    return Promise.all(
      sources.map(async (s) => {
        const own = pages.filter((p) => p.sourceId === s._id);
        let indexed = 0;
        let failed = 0;
        for (const p of own) {
          const e = await getExtraction(ctx, p._id);
          if (e?.status === "done") indexed++;
          else if (e?.status === "failed") failed++;
        }
        return {
          _id: s._id,
          name: s.name,
          pageCount: own.length,
          indexed,
          failed,
        };
      }),
    );
  },
});
