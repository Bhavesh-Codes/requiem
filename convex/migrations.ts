import {
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { Id } from "./_generated/dataModel";
import { A4, pageHashes, upgradePageData } from "./lib/pageData";

// One-off migrations. Each is idempotent and safe to re-run.
// Run with: npx convex run migrations:pagesToV2

// Pages still on v1 data (or missing a background/size).
export const pagesNeedingV2 = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("pages")
      .paginate({ cursor: args.cursor, numItems: 50 });
    return {
      ids: page.page
        .filter(
          (p) =>
            !p.background ||
            !p.width ||
            (p.data && (p.data as { v?: number }).v !== 2) ||
            (!!p.dataFileId && p.inkHash === undefined),
        )
        .map((p) => ({ id: p._id, inFile: !!p.dataFileId })),
      cursor: page.continueCursor,
      isDone: page.isDone,
    };
  },
});

export const getPageFileUrl = internalQuery({
  args: { pageId: v.id("pages") },
  handler: async (ctx, args) => {
    const page = await ctx.db.get(args.pageId);
    return page?.dataFileId ? await ctx.storage.getUrl(page.dataFileId) : null;
  },
});

// Converts one page to v2 and moves its extraction's hashes along with it,
// so a page whose AI view was current stays current (no re-OCR).
export const migratePage = internalMutation({
  args: {
    pageId: v.id("pages"),
    // for pages whose data lives in file storage: already-upgraded data
    // re-uploaded by the action
    fileData: v.optional(v.any()),
    newFileId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    const page = await ctx.db.get(args.pageId);
    if (!page) return;
    const data = upgradePageData(args.fileData ?? page.data);
    const background = page.background ?? "blank";
    const hashes = pageHashes(data, background, page.sourceHash);

    const patch: Record<string, unknown> = {
      background,
      width: page.width ?? A4.width,
      height: page.height ?? A4.height,
      contentHash: hashes.contentHash,
      inkHash: hashes.inkHash,
      typedText: hashes.typedText,
    };
    if (args.newFileId) {
      if (page.dataFileId) await ctx.storage.delete(page.dataFileId);
      patch.dataFileId = args.newFileId;
    } else if (!page.dataFileId) {
      patch.data = data;
    }
    const oldInk = page.inkHash ?? page.strokesHash;
    if (page.imageStrokesHash && page.imageStrokesHash === oldInk) {
      patch.imageStrokesHash = hashes.inkHash;
    }
    await ctx.db.patch("pages", page._id, patch);

    const extraction = await ctx.db
      .query("pageExtractions")
      .withIndex("by_page", (q) => q.eq("pageId", page._id))
      .unique();
    if (extraction) {
      const wasCurrent =
        extraction.status === "done" &&
        extraction.contentHash === page.contentHash;
      const oldOcrInk = extraction.inkHash ?? extraction.strokesHash;
      await ctx.db.patch("pageExtractions", extraction._id, {
        ...(wasCurrent ? { contentHash: hashes.contentHash } : {}),
        ...(oldOcrInk !== undefined && oldOcrInk === oldInk
          ? { inkHash: hashes.inkHash }
          : {}),
        annotationText: extraction.annotationText ?? extraction.text,
      });
    }
  },
});

export const pagesToV2 = internalAction({
  args: {},
  handler: async (ctx) => {
    let cursor: string | null = null;
    let migrated = 0;
    for (;;) {
      const batch: {
        ids: { id: Id<"pages">; inFile: boolean }[];
        cursor: string;
        isDone: boolean;
      } = await ctx.runQuery(internal.migrations.pagesNeedingV2, { cursor });
      for (const { id, inFile } of batch.ids) {
        if (inFile) {
          const url = await ctx.runQuery(internal.migrations.getPageFileUrl, {
            pageId: id,
          });
          if (!url) continue;
          const upgraded = upgradePageData(await (await fetch(url)).json());
          const newFileId = await ctx.storage.store(
            new Blob([JSON.stringify(upgraded)], { type: "application/json" }),
          );
          await ctx.runMutation(internal.migrations.migratePage, {
            pageId: id,
            newFileId,
            fileData: upgraded,
          });
        } else {
          await ctx.runMutation(internal.migrations.migratePage, { pageId: id });
        }
        migrated++;
      }
      if (batch.isDone) break;
      cursor = batch.cursor;
    }
    return { migrated };
  },
});
