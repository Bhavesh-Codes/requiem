import {
  query,
  mutation,
  internalAction,
  internalMutation,
  MutationCtx,
  QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { v, ConvexError } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import {
  requireGroupPermission,
  requireItemRead,
  requireProject,
  requireUser,
  logActivity,
} from "./helpers";
import { can } from "./lib/groupRoles";
import { copyPagesInto, deleteProjectContents } from "./lib/snapshot";
import { rag } from "./rag";
import { enqueueIndex, indexPool } from "./indexing";
import { insertTextPages, pageMeta, sourceResolver } from "./pages";
import { insertPdfPages, pdfPagesValidator } from "./sources";

export const groupNamespace = (groupId: Id<"groups">) => `group:${groupId}`;
export const groupEntryKey = (itemId: Id<"groupItems">, pageId: Id<"pages">) =>
  `${itemId}:${pageId}`;

async function snapshotPages(ctx: MutationCtx, projectId: Id<"projects">) {
  return await ctx.db
    .query("pages")
    .withIndex("by_project_order", (q) => q.eq("projectId", projectId))
    .take(1000);
}

async function unindexItem(ctx: MutationCtx, item: Doc<"groupItems">) {
  const namespace = await rag.getNamespace(ctx, { namespace: groupNamespace(item.groupId) });
  if (!namespace) return;
  for (const page of await snapshotPages(ctx, item.snapshotProjectId)) {
    await rag.deleteByKeyAsync(ctx, {
      namespaceId: namespace.namespaceId,
      key: groupEntryKey(item._id, page._id),
    });
  }
}

async function deleteSnapshot(ctx: MutationCtx, projectId: Id<"projects">) {
  await deleteProjectContents(ctx, projectId);
  if (await ctx.db.get(projectId)) await ctx.db.delete("projects", projectId);
}

export async function removeItemCompletely(ctx: MutationCtx, item: Doc<"groupItems">) {
  await unindexItem(ctx, item);
  // group quizzes written from this item go with it
  const quizzes = await ctx.db
    .query("quizzes")
    .withIndex("by_group", (q) => q.eq("groupId", item.groupId))
    .take(500);
  for (const quiz of quizzes) {
    if (quiz.itemId !== item._id) continue;
    const attempts = await ctx.db
      .query("quizAttempts")
      .withIndex("by_quiz", (q) => q.eq("quizId", quiz._id))
      .take(2000);
    for (const a of attempts) await ctx.db.delete("quizAttempts", a._id);
    await ctx.db.delete("quizzes", quiz._id);
  }
  await deleteSnapshot(ctx, item.snapshotProjectId);
  for (const status of ["open", "resolved"] as const) {
    const reports = await ctx.db
      .query("reports")
      .withIndex("by_group_and_status", (q) => q.eq("groupId", item.groupId).eq("status", status))
      .take(500);
    for (const r of reports) if (r.itemId === item._id) await ctx.db.delete("reports", r._id);
  }
  await ctx.db.delete("groupItems", item._id);
}

async function enqueueGroupIndex(ctx: MutationCtx, itemId: Id<"groupItems">) {
  await indexPool.enqueueAction(ctx, internal.groupIndex.indexItem, { itemId }, { retry: true });
}

// An item went live: index it for the group AI and tell the group.
async function onPublished(ctx: MutationCtx, item: Doc<"groupItems">) {
  await enqueueGroupIndex(ctx, item._id);
  await logActivity(ctx, {
    groupId: item.groupId,
    actorId: item.submittedBy,
    kind: "published",
    detail: item.title,
    itemId: item._id,
  });
}

// Curators and above publish straight away; members' material is reviewed.
async function initialStatus(
  ctx: MutationCtx,
  groupId: Id<"groups">,
): Promise<{ userId: Id<"users">; status: "approved" | "pending" }> {
  const { userId, membership } = await requireGroupPermission(ctx, groupId, "submit");
  return { userId, status: can(membership.role, "publish") ? "approved" : "pending" };
}

async function newSnapshot(
  ctx: MutationCtx,
  userId: Id<"users">,
  groupId: Id<"groups">,
  title: string,
) {
  return await ctx.db.insert("projects", {
    ownerId: userId,
    title,
    pageCount: 0,
    kind: "snapshot",
    groupId,
    updatedAt: Date.now(),
  });
}

function cleanTitle(title: string, fallback: string) {
  return title.trim().slice(0, 120) || fallback;
}

// Upload a PDF (or photos, turned into a PDF in the browser) straight into
// the group library. The browser then uploads renders of scanned pages via
// `setScannedImage`, exactly like a notebook import.
export const uploadPdf = mutation({
  args: {
    groupId: v.id("groups"),
    title: v.string(),
    kind: v.union(v.literal("pdf"), v.literal("image")),
    file: pdfPagesValidator,
    acceptTerms: v.literal(true),
  },
  handler: async (ctx, args) => {
    const { userId, status } = await initialStatus(ctx, args.groupId);
    const title = cleanTitle(args.title, args.file.name.replace(/\.pdf$/i, ""));
    const snapshotProjectId = await newSnapshot(ctx, userId, args.groupId, title);
    const result = await insertPdfPages(ctx, userId, snapshotProjectId, args.file);
    const pageCount = args.file.pages.length;
    await ctx.db.patch("projects", snapshotProjectId, { pageCount });
    const itemId = await ctx.db.insert("groupItems", {
      groupId: args.groupId,
      snapshotProjectId,
      sourceId: result.sourceId,
      kind: args.kind,
      title,
      pageCount,
      submittedBy: userId,
      status,
      reviewedBy: status === "approved" ? userId : undefined,
      pinned: false,
      publishedAt: Date.now(),
    });
    if (status === "approved") await onPublished(ctx, (await ctx.db.get(itemId))!);
    return { itemId, status, pageIds: result.pageIds, needImages: result.needImages };
  },
});

// A scanned page's render for an upload I made; starts its OCR.
export const setScannedImage = mutation({
  args: { itemId: v.id("groupItems"), pageId: v.id("pages"), imageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const item = await ctx.db.get(args.itemId);
    const page = await ctx.db.get(args.pageId);
    if (!item || item.submittedBy !== userId || !page || page.projectId !== item.snapshotProjectId) {
      await ctx.storage.delete(args.imageId);
      throw new ConvexError("Page not found");
    }
    if (page.background !== "pdf") throw new ConvexError("Not a PDF page");
    if (page.sourceImageId) await ctx.storage.delete(page.sourceImageId);
    await ctx.db.patch("pages", page._id, { sourceImageId: args.imageId });
    await enqueueIndex(ctx, page._id);
  },
});

// A text or Markdown file, laid out as typed pages.
export const uploadText = mutation({
  args: {
    groupId: v.id("groups"),
    title: v.string(),
    text: v.string(),
    acceptTerms: v.literal(true),
  },
  handler: async (ctx, args) => {
    const { userId, status } = await initialStatus(ctx, args.groupId);
    const text = args.text.slice(0, 200_000);
    if (!text.trim()) throw new ConvexError("That file is empty");
    const title = cleanTitle(args.title, "Document");
    const snapshotProjectId = await newSnapshot(ctx, userId, args.groupId, title);
    const pageIds = await insertTextPages(ctx, snapshotProjectId, title, text, null, null);
    if (pageIds.length > 100) throw new ConvexError("That file is too long (over 100 pages)");
    await ctx.db.patch("projects", snapshotProjectId, { pageCount: pageIds.length });
    const itemId = await ctx.db.insert("groupItems", {
      groupId: args.groupId,
      snapshotProjectId,
      kind: "document",
      title,
      pageCount: pageIds.length,
      submittedBy: userId,
      status,
      reviewedBy: status === "approved" ? userId : undefined,
      pinned: false,
      publishedAt: Date.now(),
    });
    // typed text needs no OCR: this only extracts and embeds it
    for (const pageId of pageIds) {
      await ctx.db.insert("pageExtractions", {
        pageId,
        projectId: snapshotProjectId,
        text: "",
        topics: [],
        contentHash: "",
        status: "pending",
        requestedAt: Date.now(),
      });
      await enqueueIndex(ctx, pageId);
    }
    if (status === "approved") await onPublished(ctx, (await ctx.db.get(itemId))!);
    return { itemId, status };
  },
});

// Publish a notebook (or one PDF from it) as a frozen snapshot. Owners and
// curators are auto-approved; member submissions wait for review.
// Publishing the same notebook again replaces the group's copy.
export const submit = mutation({
  args: {
    groupId: v.id("groups"),
    projectId: v.id("projects"),
    sourceId: v.optional(v.id("sources")),
    acceptTerms: v.literal(true),
  },
  handler: async (ctx, args) => {
    const { userId, status } = await initialStatus(ctx, args.groupId);
    const { project } = await requireProject(ctx, args.projectId);
    let pages = await snapshotPages(ctx, project._id);
    let title = project.title;
    if (args.sourceId) {
      const source = await ctx.db.get(args.sourceId);
      if (!source || source.projectId !== project._id) throw new ConvexError("PDF not found");
      pages = pages.filter((p) => p.sourceId === args.sourceId);
      title = source.name.replace(/\.pdf$/i, "");
    }
    if (pages.length === 0) throw new ConvexError("Nothing to share yet");

    const snapshotProjectId = await ctx.db.insert("projects", {
      ownerId: userId,
      title,
      pageCount: pages.length,
      kind: "snapshot",
      snapshotOf: project._id,
      groupId: args.groupId,
      updatedAt: Date.now(),
    });
    await copyPagesInto(ctx, pages, snapshotProjectId);

    const fields = {
      snapshotProjectId,
      kind: args.sourceId ? ("pdf" as const) : ("notebook" as const),
      title,
      pageCount: pages.length,
      status,
      reviewedBy: status === "approved" ? userId : undefined,
      publishedAt: Date.now(),
    };
    const previous = (
      await ctx.db
        .query("groupItems")
        .withIndex("by_source_project", (q) => q.eq("sourceProjectId", project._id))
        .take(50)
    ).find(
      (i) =>
        i.groupId === args.groupId &&
        i.submittedBy === userId &&
        (i.sourceId ?? null) === (args.sourceId ?? null),
    );
    let itemId: Id<"groupItems">;
    if (previous) {
      await unindexItem(ctx, previous);
      await deleteSnapshot(ctx, previous.snapshotProjectId);
      await ctx.db.patch("groupItems", previous._id, fields);
      itemId = previous._id;
    } else {
      itemId = await ctx.db.insert("groupItems", {
        groupId: args.groupId,
        sourceProjectId: project._id,
        sourceId: args.sourceId,
        submittedBy: userId,
        pinned: false,
        ...fields,
      });
    }
    if (status === "approved") {
      // re-sharing an item that's already live just refreshes its index
      if (previous?.status === "approved") await enqueueGroupIndex(ctx, itemId);
      else await onPublished(ctx, (await ctx.db.get(itemId))!);
    }
    return { itemId, status, updated: !!previous };
  },
});

async function itemRow(ctx: QueryCtx, item: Doc<"groupItems">) {
  const author = await ctx.db.get(item.submittedBy);
  return {
    _id: item._id,
    title: item.title,
    kind: item.kind,
    pageCount: item.pageCount,
    status: item.status,
    pinned: item.pinned,
    collectionId: item.collectionId ?? null,
    publishedAt: item.publishedAt,
    submittedBy: item.submittedBy,
    authorName: author?.name ?? author?.email ?? "Unknown",
  };
}

export const listLibrary = query({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    const { userId } = await requireGroupPermission(ctx, args.groupId, "view");
    const approved = await ctx.db
      .query("groupItems")
      .withIndex("by_group_and_status", (q) => q.eq("groupId", args.groupId).eq("status", "approved"))
      .take(500);
    const mine = (
      await ctx.db
        .query("groupItems")
        .withIndex("by_group_and_status", (q) => q.eq("groupId", args.groupId).eq("status", "pending"))
        .take(500)
    ).filter((i) => i.submittedBy === userId);
    const collections = await ctx.db
      .query("groupCollections")
      .withIndex("by_group", (q) => q.eq("groupId", args.groupId))
      .take(100);
    return {
      items: await Promise.all(approved.map((i) => itemRow(ctx, i))),
      myPending: await Promise.all(mine.map((i) => itemRow(ctx, i))),
      collections: collections.map((c) => ({ _id: c._id, name: c.name })),
    };
  },
});

export const listPending = query({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    await requireGroupPermission(ctx, args.groupId, "moderate");
    const items = await ctx.db
      .query("groupItems")
      .withIndex("by_group_and_status", (q) => q.eq("groupId", args.groupId).eq("status", "pending"))
      .take(200);
    const reports = await ctx.db
      .query("reports")
      .withIndex("by_group_and_status", (q) => q.eq("groupId", args.groupId).eq("status", "open"))
      .take(200);
    return {
      items: await Promise.all(items.map((i) => itemRow(ctx, i))),
      reports: await Promise.all(
        reports.map(async (r) => {
          const item = await ctx.db.get(r.itemId);
          const by = await ctx.db.get(r.reportedBy);
          return {
            _id: r._id,
            itemId: r.itemId,
            itemTitle: item?.title ?? "(removed)",
            reason: r.reason,
            details: r.details ?? "",
            reportedBy: by?.name ?? by?.email ?? "Unknown",
          };
        }),
      ),
    };
  },
});

export const review = mutation({
  args: { itemId: v.id("groupItems"), approve: v.boolean() },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.itemId);
    if (!item) throw new ConvexError("Item not found");
    const { userId } = await requireGroupPermission(ctx, item.groupId, "moderate");
    if (item.status !== "pending") throw new ConvexError("Already reviewed");
    await ctx.db.patch("groupItems", item._id, {
      status: args.approve ? "approved" : "rejected",
      reviewedBy: userId,
    });
    if (args.approve) await onPublished(ctx, item);
  },
});

export const remove = mutation({
  args: { itemId: v.id("groupItems") },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.itemId);
    if (!item) throw new ConvexError("Item not found");
    await requireGroupPermission(ctx, item.groupId, "moderate");
    await removeItemCompletely(ctx, item);
  },
});

export const setPinned = mutation({
  args: { itemId: v.id("groupItems"), pinned: v.boolean() },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.itemId);
    if (!item) throw new ConvexError("Item not found");
    await requireGroupPermission(ctx, item.groupId, "moderate");
    await ctx.db.patch("groupItems", item._id, { pinned: args.pinned });
  },
});

export const setCollection = mutation({
  args: { itemId: v.id("groupItems"), collectionId: v.union(v.id("groupCollections"), v.null()) },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.itemId);
    if (!item) throw new ConvexError("Item not found");
    await requireGroupPermission(ctx, item.groupId, "moderate");
    if (args.collectionId) {
      const c = await ctx.db.get(args.collectionId);
      if (!c || c.groupId !== item.groupId) throw new ConvexError("Collection not found");
    }
    await ctx.db.patch("groupItems", item._id, { collectionId: args.collectionId ?? undefined });
  },
});

export const createCollection = mutation({
  args: { groupId: v.id("groups"), name: v.string() },
  handler: async (ctx, args) => {
    await requireGroupPermission(ctx, args.groupId, "moderate");
    const name = args.name.trim().slice(0, 60);
    if (!name) throw new ConvexError("Name the collection");
    const last = await ctx.db
      .query("groupCollections")
      .withIndex("by_group", (q) => q.eq("groupId", args.groupId))
      .order("desc")
      .first();
    return await ctx.db.insert("groupCollections", {
      groupId: args.groupId,
      name,
      order: (last?.order ?? 0) + 1,
    });
  },
});

export const deleteCollection = mutation({
  args: { collectionId: v.id("groupCollections") },
  handler: async (ctx, args) => {
    const c = await ctx.db.get(args.collectionId);
    if (!c) return;
    await requireGroupPermission(ctx, c.groupId, "moderate");
    const items = await ctx.db
      .query("groupItems")
      .withIndex("by_group_and_status", (q) => q.eq("groupId", c.groupId).eq("status", "approved"))
      .take(500);
    for (const i of items) {
      if (i.collectionId === c._id) await ctx.db.patch("groupItems", i._id, { collectionId: undefined });
    }
    await ctx.db.delete("groupCollections", c._id);
  },
});

export const report = mutation({
  args: {
    itemId: v.id("groupItems"),
    reason: v.union(v.literal("copyright"), v.literal("inappropriate"), v.literal("other")),
    details: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId, item } = await requireItemRead(ctx, args.itemId);
    await ctx.db.insert("reports", {
      groupId: item.groupId,
      itemId: item._id,
      reportedBy: userId,
      reason: args.reason,
      details: args.details?.trim().slice(0, 1000),
      status: "open",
    });
  },
});

export const resolveReport = mutation({
  args: { reportId: v.id("reports"), removeItem: v.boolean() },
  handler: async (ctx, args) => {
    const r = await ctx.db.get(args.reportId);
    if (!r) throw new ConvexError("Report not found");
    await requireGroupPermission(ctx, r.groupId, "moderate");
    const item = await ctx.db.get(r.itemId);
    if (args.removeItem && item) await removeItemCompletely(ctx, item);
    else await ctx.db.patch("reports", r._id, { status: "resolved" });
  },
});

// Read-only viewer: the snapshot's pages (approved items for members).
export const itemPages = query({
  args: { itemId: v.id("groupItems") },
  handler: async (ctx, args) => {
    const { item, membership } = await requireItemRead(ctx, args.itemId);
    const pages = await ctx.db
      .query("pages")
      .withIndex("by_project_order", (q) => q.eq("projectId", item.snapshotProjectId))
      .take(1000);
    const resolve = sourceResolver(ctx);
    const author = await ctx.db.get(item.submittedBy);
    return {
      item: {
        _id: item._id,
        groupId: item.groupId,
        title: item.title,
        status: item.status,
        authorName: author?.name ?? author?.email ?? "Unknown",
        canReview: can(membership.role, "moderate"),
      },
      pages: await Promise.all(
        pages.map(async (p) => ({
          _id: p._id,
          title: p.title,
          meta: await pageMeta(p, resolve),
          data: p.dataFileId ? null : (p.data ?? null),
          dataFileUrl: p.dataFileId ? await ctx.storage.getUrl(p.dataFileId) : null,
        })),
      ),
    };
  },
});

// Copy an approved item into my own notebooks. PDF files are shared, my ink
// stays private, and nothing is re-OCR'd (only embeddings for my project).
export const fork = mutation({
  args: { itemId: v.id("groupItems") },
  handler: async (ctx, args) => {
    const { userId, item } = await requireItemRead(ctx, args.itemId);
    if (item.status !== "approved") throw new ConvexError("Only approved items can be forked");
    const pages = await snapshotPages(ctx, item.snapshotProjectId);
    const projectId = await ctx.db.insert("projects", {
      ownerId: userId,
      title: item.title,
      pageCount: pages.length,
      kind: "personal",
      forkedFrom: item._id,
      updatedAt: Date.now(),
    });
    const pageIds = await copyPagesInto(ctx, pages, projectId);
    for (const pageId of pageIds) await enqueueIndex(ctx, pageId);
    return projectId;
  },
});

export const copyDataFile = internalAction({
  args: { fromFileId: v.id("_storage"), toPageId: v.id("pages") },
  handler: async (ctx, args) => {
    const blob = await ctx.storage.get(args.fromFileId);
    if (!blob) return;
    const fileId = await ctx.storage.store(blob);
    await ctx.runMutation(internal.groupItems.attachDataFile, { pageId: args.toPageId, fileId });
  },
});

export const attachDataFile = internalMutation({
  args: { pageId: v.id("pages"), fileId: v.id("_storage") },
  handler: async (ctx, args) => {
    if (!(await ctx.db.get(args.pageId))) {
      await ctx.storage.delete(args.fileId);
      return;
    }
    await ctx.db.patch("pages", args.pageId, { dataFileId: args.fileId });
  },
});
