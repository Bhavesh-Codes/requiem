import { MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { Doc, Id } from "../_generated/dataModel";

// Copies pages (+ their extractions) into another project. Used for
// publishing a snapshot to a group and for forking one.
// - PDF files are referenced, never duplicated: each copy gets its own
//   `sources` row pointing at the same stored file.
// - Per-page files that saves replace (thumbnail, OCR images, big page
//   JSON) are not shared, so one copy can never delete another's files.
//   Big page JSON is copied by an action; the rest is regenerated.
// - Extractions are copied, so the copy is searchable without any new
//   vision calls (only embeddings).
export async function copyPagesInto(
  ctx: MutationCtx,
  pages: Doc<"pages">[],
  toProjectId: Id<"projects">,
) {
  const sourceMap = new Map<Id<"sources">, Id<"sources">>();
  const newPageIds: Id<"pages">[] = [];
  for (const page of pages) {
    let sourceId: Id<"sources"> | undefined;
    if (page.sourceId) {
      sourceId = sourceMap.get(page.sourceId);
      if (!sourceId) {
        const src = await ctx.db.get(page.sourceId);
        if (src) {
          sourceId = await ctx.db.insert("sources", {
            projectId: toProjectId,
            name: src.name,
            storageId: src.storageId,
            sha256: src.sha256,
            pageCount: src.pageCount,
            kind: src.kind,
            status: src.status,
          });
          sourceMap.set(page.sourceId, sourceId);
        }
      }
    }
    const newPageId = await ctx.db.insert("pages", {
      projectId: toProjectId,
      title: page.title,
      order: page.order,
      data: page.dataFileId ? undefined : page.data,
      background: page.background,
      template: page.template,
      sourceId,
      sourcePageIndex: page.sourcePageIndex,
      sourceHash: page.sourceHash,
      width: page.width,
      height: page.height,
      contentHash: page.contentHash,
      inkHash: page.inkHash,
      typedText: page.typedText,
      highlightText: page.highlightText,
      updatedAt: Date.now(),
    });
    newPageIds.push(newPageId);
    if (page.dataFileId) {
      await ctx.scheduler.runAfter(0, internal.groupItems.copyDataFile, {
        fromFileId: page.dataFileId,
        toPageId: newPageId,
      });
    }
    const extraction = await ctx.db
      .query("pageExtractions")
      .withIndex("by_page", (q) => q.eq("pageId", page._id))
      .unique();
    if (extraction && extraction.status === "done") {
      await ctx.db.insert("pageExtractions", {
        pageId: newPageId,
        projectId: toProjectId,
        text: extraction.text,
        sourceText: extraction.sourceText,
        method: extraction.method,
        sourceHash: extraction.sourceHash,
        annotationText: extraction.annotationText,
        ocrText: extraction.ocrText,
        topics: extraction.topics,
        contentHash: extraction.contentHash,
        inkHash: extraction.inkHash,
        status: "done",
      });
    }
  }
  return newPageIds;
}

// Deletes a project's pages, extractions and per-page files. PDF files are
// shared between copies, so they're never deleted here.
export async function deleteProjectContents(
  ctx: MutationCtx,
  projectId: Id<"projects">,
) {
  const pages = await ctx.db
    .query("pages")
    .withIndex("by_project_order", (q) => q.eq("projectId", projectId))
    .take(1000);
  for (const page of pages) {
    if (page.dataFileId) await ctx.storage.delete(page.dataFileId);
    if (page.thumbnailId) await ctx.storage.delete(page.thumbnailId);
    if (page.imageId) await ctx.storage.delete(page.imageId);
    const extraction = await ctx.db
      .query("pageExtractions")
      .withIndex("by_page", (q) => q.eq("pageId", page._id))
      .unique();
    if (extraction) {
      if (extraction.jobId) await ctx.scheduler.cancel(extraction.jobId);
      await ctx.db.delete("pageExtractions", extraction._id);
    }
    await ctx.db.delete("pages", page._id);
  }
  const sources = await ctx.db
    .query("sources")
    .withIndex("by_project", (q) => q.eq("projectId", projectId))
    .take(100);
  for (const s of sources) await ctx.db.delete("sources", s._id);
  return pages.map((p) => p._id);
}
