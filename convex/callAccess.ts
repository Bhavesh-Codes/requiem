import { internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { userLabel } from "./helpers";

// Who may join a group's call: active members only, whatever their role.
// Used by callToken.joinToken, which mints the LiveKit token; keep the
// membership rule here so the call module has a single gate.
export const check = internalQuery({
  args: { groupId: v.id("groups"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const group = await ctx.db.get(args.groupId);
    if (!group) return null;
    const membership = await ctx.db
      .query("groupMembers")
      .withIndex("by_group_and_user", (q) =>
        q.eq("groupId", args.groupId).eq("userId", args.userId),
      )
      .unique();
    if (!membership || membership.status !== "active") return null;
    return {
      name: await userLabel(ctx, args.userId),
      role: membership.role,
      groupName: group.name,
    };
  },
});
