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
  requireGroupRole,
  requireItemRead,
  requireProject,
  roleAtLeast,
} from "./helpers";
import { copyPagesInto, deleteProjectContents } from "./lib/snapshot";
import { rag } from "./rag";
import { enqueueIndex, indexPool } from "./indexing";
import { pageMeta, sourceResolver } from "./pages";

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
    const { userId, membership } = await requireGroupRole(ctx, args.groupId, "member");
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

    const status: "approved" | "pending" = roleAtLeast(membership.role, "curator")
      ? "approved"
      : "pending";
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
    if (status === "approved") await enqueueGroupIndex(ctx, itemId);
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
    const { userId } = await requireGroupRole(ctx, args.groupId, "member");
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
    await requireGroupRole(ctx, args.groupId, "curator");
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
    const { userId } = await requireGroupRole(ctx, item.groupId, "curator");
    if (item.status !== "pending") throw new ConvexError("Already reviewed");
    await ctx.db.patch("groupItems", item._id, {
      status: args.approve ? "approved" : "rejected",
      reviewedBy: userId,
    });
    if (args.approve) await enqueueGroupIndex(ctx, item._id);
  },
});

export const remove = mutation({
  args: { itemId: v.id("groupItems") },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.itemId);
    if (!item) throw new ConvexError("Item not found");
    await requireGroupRole(ctx, item.groupId, "curator");
    await removeItemCompletely(ctx, item);
  },
});

export const setPinned = mutation({
  args: { itemId: v.id("groupItems"), pinned: v.boolean() },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.itemId);
    if (!item) throw new ConvexError("Item not found");
    await requireGroupRole(ctx, item.groupId, "curator");
    await ctx.db.patch("groupItems", item._id, { pinned: args.pinned });
  },
});

export const setCollection = mutation({
  args: { itemId: v.id("groupItems"), collectionId: v.union(v.id("groupCollections"), v.null()) },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.itemId);
    if (!item) throw new ConvexError("Item not found");
    await requireGroupRole(ctx, item.groupId, "curator");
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
    await requireGroupRole(ctx, args.groupId, "curator");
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
    await requireGroupRole(ctx, c.groupId, "curator");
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
    await requireGroupRole(ctx, r.groupId, "curator");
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
        canReview: roleAtLeast(membership.role, "curator"),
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
