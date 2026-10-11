import {
  action,
  query,
  mutation,
  internalQuery,
  internalMutation,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { v, ConvexError } from "convex/values";
import { Id } from "./_generated/dataModel";
import { generateText } from "ai";
import { requirePage } from "./helpers";
import { withTextModel, withVisionModel } from "./ai/models";
import { REFINE_PROMPTS, READ_INK_PROMPT } from "./ai/prompts";

const refineAction = v.union(
  v.literal("simplify"),
  v.literal("grammar"),
  v.literal("structure"),
  v.literal("improve"),
  v.literal("exam"),
);
const anchor = v.object({ x: v.number(), y: v.number(), w: v.number(), h: v.number() });

export const checkPage = internalQuery({
  args: { pageId: v.id("pages") },
  handler: async (ctx, args) => {
    const { userId, project } = await requirePage(ctx, args.pageId);
    return { userId, projectId: project._id };
  },
});

export const imageUrl = internalQuery({
  args: { pageId: v.id("pages"), imageId: v.id("_storage") },
  handler: async (ctx, args) => {
    await requirePage(ctx, args.pageId);
    return await ctx.storage.getUrl(args.imageId);
  },
});

// Proposes a refinement of selected text or handwriting. Nothing on the page
// changes here: the result waits as a suggestion until the student accepts.
export const create = action({
  args: {
    pageId: v.id("pages"),
    action: refineAction,
    target: v.union(
      v.object({ kind: v.literal("text"), textBoxId: v.string(), text: v.string(), anchor }),
      v.object({ kind: v.literal("ink"), imageId: v.id("_storage"), anchor }),
    ),
  },
  handler: async (ctx, args): Promise<Id<"suggestions">> => {
    await ctx.runQuery(internal.refine.checkPage, { pageId: args.pageId });

    let original: string;
    if (args.target.kind === "text") {
      original = args.target.text.trim();
    } else {
      // Read the selected handwriting first (vision), then refine as text.
      const url = await ctx.runQuery(internal.refine.imageUrl, {
        pageId: args.pageId,
        imageId: args.target.imageId,
      });
      if (!url) throw new ConvexError("Selection image not found");
      const res = await fetch(url);
      const data = new Uint8Array(await res.arrayBuffer());
      const mediaType = res.headers.get("content-type") ?? "image/png";
      original = await withVisionModel(async ({ model, providerOptions }) => {
        const r = await generateText({
          model,
          providerOptions,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: READ_INK_PROMPT },
                { type: "file", data, mediaType },
              ],
            },
          ],
        });
        return r.text.trim();
      });
      await ctx.storage.delete(args.target.imageId);
    }
    if (!original) throw new ConvexError("There's no readable text in the selection.");

    const proposed = await withTextModel(async ({ model, providerOptions }) => {
      const r = await generateText({
        model,
        providerOptions,
        system: REFINE_PROMPTS[args.action],
        prompt: original,
      });
      return r.text.trim();
    });

    return await ctx.runMutation(internal.refine.save, {
      pageId: args.pageId,
      action: args.action,
      targetKind: args.target.kind,
      targetId: args.target.kind === "text" ? args.target.textBoxId : "ink",
      anchor: args.target.anchor,
      original,
      proposed,
    });
  },
});

export const save = internalMutation({
  args: {
    pageId: v.id("pages"),
    action: refineAction,
    targetKind: v.union(v.literal("text"), v.literal("ink")),
    targetId: v.string(),
    anchor,
    original: v.string(),
    proposed: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId, project } = await requirePage(ctx, args.pageId);
    return await ctx.db.insert("suggestions", {
      ...args,
      projectId: project._id,
      createdBy: userId,
      status: "pending",
    });
  },
});

export const listPending = query({
  args: { pageId: v.id("pages") },
  handler: async (ctx, args) => {
    await requirePage(ctx, args.pageId);
    return await ctx.db
      .query("suggestions")
      .withIndex("by_page_status", (q) => q.eq("pageId", args.pageId).eq("status", "pending"))
      .take(20);
  },
});

// Accept records what was applied (the editor applies it, so it's undoable);
// reject leaves the page untouched.
export const resolve = mutation({
  args: {
    suggestionId: v.id("suggestions"),
    accept: v.boolean(),
    finalText: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const s = await ctx.db.get(args.suggestionId);
    if (!s) throw new ConvexError("Suggestion not found");
    await requirePage(ctx, s.pageId);
    if (s.status !== "pending") return;
    await ctx.db.patch("suggestions", s._id, {
      status: args.accept ? "accepted" : "rejected",
      finalText: args.accept ? (args.finalText ?? s.proposed) : undefined,
    });
  },
});
