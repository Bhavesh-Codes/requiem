import { query, mutation } from "./_generated/server";
import { v, ConvexError } from "convex/values";
import { requireGroupPermission, userLabel } from "./helpers";
import { can } from "./lib/groupRoles";

const MAX_MESSAGE = 2000;

// The members' discussion, oldest first (the latest 150).
export const listMessages = query({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    const { userId, membership } = await requireGroupPermission(ctx, args.groupId, "view");
    const latest = await ctx.db
      .query("groupMessages")
      .withIndex("by_group", (q) => q.eq("groupId", args.groupId))
      .order("desc")
      .take(150);
    const names = new Map<string, string>();
    const moderator = can(membership.role, "moderate");
    const rows = await Promise.all(
      latest.reverse().map(async (m) => {
        if (!names.has(m.userId)) names.set(m.userId, await userLabel(ctx, m.userId));
        const item = m.itemId ? await ctx.db.get(m.itemId) : null;
        return {
          _id: m._id,
          body: m.body,
          at: m._creationTime,
          author: names.get(m.userId)!,
          isMine: m.userId === userId,
          canDelete: m.userId === userId || moderator,
          // only live items are linked; a removed one just drops the chip
          item: item && item.status === "approved" ? { _id: item._id, title: item.title } : null,
        };
      }),
    );
    return rows;
  },
});

export const sendMessage = mutation({
  args: {
    groupId: v.id("groups"),
    body: v.string(),
    itemId: v.optional(v.id("groupItems")),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireGroupPermission(ctx, args.groupId, "discuss");
    const body = args.body.trim().slice(0, MAX_MESSAGE);
    if (!body) throw new ConvexError("Write a message first");
    if (args.itemId) {
      const item = await ctx.db.get(args.itemId);
      if (!item || item.groupId !== args.groupId || item.status !== "approved") {
        throw new ConvexError("That item isn't in the library");
      }
    }
    await ctx.db.insert("groupMessages", {
      groupId: args.groupId,
      userId,
      body,
      itemId: args.itemId,
    });
  },
});

export const deleteMessage = mutation({
  args: { messageId: v.id("groupMessages") },
  handler: async (ctx, args) => {
    const message = await ctx.db.get(args.messageId);
    if (!message) return;
    const { userId, membership } = await requireGroupPermission(ctx, message.groupId, "view");
    if (message.userId !== userId && !can(membership.role, "moderate")) {
      throw new ConvexError("You can only delete your own messages");
    }
    await ctx.db.delete("groupMessages", message._id);
  },
});

// Recent activity: joins, new library items, quizzes, role changes.
export const listActivity = query({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    await requireGroupPermission(ctx, args.groupId, "view");
    const rows = await ctx.db
      .query("groupActivity")
      .withIndex("by_group", (q) => q.eq("groupId", args.groupId))
      .order("desc")
      .take(30);
    return Promise.all(
      rows.map(async (a) => ({
        _id: a._id,
        kind: a.kind,
        at: a._creationTime,
        actor: await userLabel(ctx, a.actorId),
        target: a.targetUserId ? await userLabel(ctx, a.targetUserId) : null,
        detail: a.detail,
        itemId: a.itemId ?? null,
        quizId: a.quizId ?? null,
      })),
    );
  },
});
