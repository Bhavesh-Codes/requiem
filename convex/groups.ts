import { query, mutation, MutationCtx, QueryCtx } from "./_generated/server";
import { v, ConvexError } from "convex/values";
import { Id } from "./_generated/dataModel";
import { requireUser, requireGroupRole, roleAtLeast } from "./helpers";
import { removeItemCompletely } from "./groupItems";

const visibility = v.union(v.literal("public"), v.literal("private"));
const joinMode = v.union(v.literal("open"), v.literal("approval"), v.literal("invite"));

function newInviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 8; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

async function userLabel(ctx: QueryCtx, userId: Id<"users">) {
  const user = await ctx.db.get(userId);
  return user?.name ?? user?.email ?? "Unknown user";
}

async function membershipOf(ctx: QueryCtx, groupId: Id<"groups">, userId: Id<"users">) {
  return await ctx.db
    .query("groupMembers")
    .withIndex("by_group_and_user", (q) => q.eq("groupId", groupId).eq("userId", userId))
    .unique();
}

async function addActiveMember(
  ctx: MutationCtx,
  groupId: Id<"groups">,
  userId: Id<"users">,
  existing: { _id: Id<"groupMembers"> } | null,
) {
  if (existing) await ctx.db.patch("groupMembers", existing._id, { status: "active" });
  else await ctx.db.insert("groupMembers", { groupId, userId, role: "member", status: "active" });
  const group = await ctx.db.get(groupId);
  if (group) await ctx.db.patch("groups", groupId, { memberCount: group.memberCount + 1 });
}

export const create = mutation({
  args: {
    name: v.string(),
    description: v.string(),
    visibility,
    joinMode,
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const name = args.name.trim().slice(0, 80);
    if (!name) throw new ConvexError("Give the group a name");
    const groupId = await ctx.db.insert("groups", {
      name,
      description: args.description.trim().slice(0, 500),
      ownerId: userId,
      visibility: args.visibility,
      joinMode: args.joinMode,
      inviteCode: newInviteCode(),
      memberCount: 1,
    });
    await ctx.db.insert("groupMembers", { groupId, userId, role: "owner", status: "active" });
    return groupId;
  },
});

// Groups I belong to (or asked to join).
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const memberships = await ctx.db
      .query("groupMembers")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(100);
    const rows = await Promise.all(
      memberships.map(async (m) => {
        const group = await ctx.db.get(m.groupId);
        return group
          ? {
              _id: group._id,
              name: group.name,
              description: group.description,
              memberCount: group.memberCount,
              visibility: group.visibility,
              role: m.role,
              status: m.status,
            }
          : null;
      }),
    );
    return rows.filter((r) => r !== null);
  },
});

// Public groups anyone signed in can find.
export const discover = query({
  args: { search: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const groups = await ctx.db
      .query("groups")
      .withIndex("by_visibility", (q) => q.eq("visibility", "public"))
      .take(100);
    const term = args.search?.trim().toLowerCase() ?? "";
    const filtered = groups.filter(
      (g) =>
        !term ||
        g.name.toLowerCase().includes(term) ||
        g.description.toLowerCase().includes(term),
    );
    return Promise.all(
      filtered.map(async (g) => {
        const m = await membershipOf(ctx, g._id, userId);
        return {
          _id: g._id,
          name: g.name,
          description: g.description,
          memberCount: g.memberCount,
          joinMode: g.joinMode,
          myStatus: m?.status ?? null,
        };
      }),
    );
  },
});

// Basic info for the join page (public groups, or anyone holding the code).
export const preview = query({
  args: { groupId: v.optional(v.id("groups")), inviteCode: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const group = args.inviteCode
      ? await ctx.db
          .query("groups")
          .withIndex("by_invite_code", (q) => q.eq("inviteCode", args.inviteCode!.toUpperCase()))
          .unique()
      : args.groupId
        ? await ctx.db.get(args.groupId)
        : null;
    if (!group) return null;
    if (!args.inviteCode && group.visibility !== "public") return null;
    const m = await membershipOf(ctx, group._id, userId);
    return {
      _id: group._id,
      name: group.name,
      description: group.description,
      memberCount: group.memberCount,
      joinMode: group.joinMode,
      myStatus: m?.status ?? null,
    };
  },
});

// The group page header: requires membership.
export const get = query({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    const { group, membership } = await requireGroupRole(ctx, args.groupId, "member");
    const isCurator = roleAtLeast(membership.role, "curator");
    let pending = 0;
    if (isCurator) {
      const [items, joins, reports] = await Promise.all([
        ctx.db
          .query("groupItems")
          .withIndex("by_group_and_status", (q) => q.eq("groupId", group._id).eq("status", "pending"))
          .take(100),
        ctx.db
          .query("groupMembers")
          .withIndex("by_group_and_status", (q) => q.eq("groupId", group._id).eq("status", "pending"))
          .take(100),
        ctx.db
          .query("reports")
          .withIndex("by_group_and_status", (q) => q.eq("groupId", group._id).eq("status", "open"))
          .take(100),
      ]);
      pending = items.length + joins.length + reports.length;
    }
    return {
      ...group,
      // only the owner sees the invite code
      inviteCode: membership.role === "owner" ? group.inviteCode : null,
      myRole: membership.role,
      pendingCount: pending,
    };
  },
});

export const join = mutation({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const group = await ctx.db.get(args.groupId);
    if (!group || group.visibility !== "public") throw new ConvexError("Group not found");
    const existing = await membershipOf(ctx, group._id, userId);
    if (existing?.status === "active") return "active";
    if (group.joinMode === "invite") throw new ConvexError("This group is invite-only");
    if (group.joinMode === "approval") {
      if (!existing) {
        await ctx.db.insert("groupMembers", {
          groupId: group._id,
          userId,
          role: "member",
          status: "pending",
        });
      }
      return "pending";
    }
    await addActiveMember(ctx, group._id, userId, existing);
    return "active";
  },
});

// An invite link/code always admits directly, whatever the join mode.
export const joinWithCode = mutation({
  args: { inviteCode: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const group = await ctx.db
      .query("groups")
      .withIndex("by_invite_code", (q) => q.eq("inviteCode", args.inviteCode.trim().toUpperCase()))
      .unique();
    if (!group) throw new ConvexError("That invite code isn't valid");
    const existing = await membershipOf(ctx, group._id, userId);
    if (existing?.status !== "active") await addActiveMember(ctx, group._id, userId, existing);
    return group._id;
  },
});

export const leave = mutation({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    const { group, membership } = await requireGroupRole(ctx, args.groupId, "member");
    if (membership.role === "owner") {
      throw new ConvexError("Transfer ownership to another member before leaving");
    }
    await ctx.db.delete("groupMembers", membership._id);
    await ctx.db.patch("groups", group._id, { memberCount: Math.max(1, group.memberCount - 1) });
  },
});

export const listMembers = query({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    const { membership } = await requireGroupRole(ctx, args.groupId, "member");
    const active = await ctx.db
      .query("groupMembers")
      .withIndex("by_group_and_status", (q) => q.eq("groupId", args.groupId).eq("status", "active"))
      .take(500);
    const rank = { owner: 0, curator: 1, member: 2 };
    const rows = await Promise.all(
      active.map(async (m) => ({
        userId: m.userId,
        role: m.role,
        name: await userLabel(ctx, m.userId),
        isMe: m.userId === membership.userId,
      })),
    );
    return rows.sort((a, b) => rank[a.role] - rank[b.role] || a.name.localeCompare(b.name));
  },
});

export const listJoinRequests = query({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    await requireGroupRole(ctx, args.groupId, "curator");
    const pending = await ctx.db
      .query("groupMembers")
      .withIndex("by_group_and_status", (q) => q.eq("groupId", args.groupId).eq("status", "pending"))
      .take(200);
    return Promise.all(
      pending.map(async (m) => ({ userId: m.userId, name: await userLabel(ctx, m.userId) })),
    );
  },
});

export const respondToJoin = mutation({
  args: { groupId: v.id("groups"), userId: v.id("users"), approve: v.boolean() },
  handler: async (ctx, args) => {
    await requireGroupRole(ctx, args.groupId, "curator");
    const m = await membershipOf(ctx, args.groupId, args.userId);
    if (!m || m.status !== "pending") throw new ConvexError("No pending request");
    if (args.approve) await addActiveMember(ctx, args.groupId, args.userId, m);
    else await ctx.db.delete("groupMembers", m._id);
  },
});

// Owner: remove anyone but themselves. Curator: remove members only.
export const removeMember = mutation({
  args: { groupId: v.id("groups"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const { group, membership } = await requireGroupRole(ctx, args.groupId, "curator");
    const target = await membershipOf(ctx, args.groupId, args.userId);
    if (!target || target.status !== "active") throw new ConvexError("Not a member");
    if (target.role === "owner") throw new ConvexError("The owner can't be removed");
    if (membership.role === "curator" && target.role !== "member") {
      throw new ConvexError("Curators can only remove members");
    }
    await ctx.db.delete("groupMembers", target._id);
    await ctx.db.patch("groups", group._id, { memberCount: Math.max(1, group.memberCount - 1) });
  },
});

// Owner only. Revoking a curator doesn't undo their past approvals.
export const setRole = mutation({
  args: {
    groupId: v.id("groups"),
    userId: v.id("users"),
    role: v.union(v.literal("curator"), v.literal("member")),
  },
  handler: async (ctx, args) => {
    await requireGroupRole(ctx, args.groupId, "owner");
    const target = await membershipOf(ctx, args.groupId, args.userId);
    if (!target || target.status !== "active") throw new ConvexError("Not a member");
    if (target.role === "owner") throw new ConvexError("Use transfer ownership instead");
    await ctx.db.patch("groupMembers", target._id, { role: args.role });
  },
});

export const transferOwnership = mutation({
  args: { groupId: v.id("groups"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const { membership } = await requireGroupRole(ctx, args.groupId, "owner");
    const target = await membershipOf(ctx, args.groupId, args.userId);
    if (!target || target.status !== "active" || target.userId === membership.userId) {
      throw new ConvexError("Pick another active member");
    }
    await ctx.db.patch("groupMembers", target._id, { role: "owner" });
    await ctx.db.patch("groupMembers", membership._id, { role: "curator" });
    await ctx.db.patch("groups", args.groupId, { ownerId: target.userId });
  },
});

export const updateSettings = mutation({
  args: {
    groupId: v.id("groups"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    visibility: v.optional(visibility),
    joinMode: v.optional(joinMode),
  },
  handler: async (ctx, args) => {
    await requireGroupRole(ctx, args.groupId, "owner");
    const patch: Record<string, string> = {};
    if (args.name !== undefined) {
      const name = args.name.trim().slice(0, 80);
      if (!name) throw new ConvexError("Give the group a name");
      patch.name = name;
    }
    if (args.description !== undefined) patch.description = args.description.trim().slice(0, 500);
    if (args.visibility) patch.visibility = args.visibility;
    if (args.joinMode) patch.joinMode = args.joinMode;
    await ctx.db.patch("groups", args.groupId, patch);
  },
});

export const regenerateInvite = mutation({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    await requireGroupRole(ctx, args.groupId, "owner");
    const inviteCode = newInviteCode();
    await ctx.db.patch("groups", args.groupId, { inviteCode });
    return inviteCode;
  },
});

export const deleteGroup = mutation({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    await requireGroupRole(ctx, args.groupId, "owner");
    for (const status of ["pending", "approved", "rejected"] as const) {
      const items = await ctx.db
        .query("groupItems")
        .withIndex("by_group_and_status", (q) => q.eq("groupId", args.groupId).eq("status", status))
        .take(500);
      for (const item of items) await removeItemCompletely(ctx, item);
    }
    for (const status of ["pending", "active"] as const) {
      const members = await ctx.db
        .query("groupMembers")
        .withIndex("by_group_and_status", (q) => q.eq("groupId", args.groupId).eq("status", status))
        .take(1000);
      for (const m of members) await ctx.db.delete("groupMembers", m._id);
    }
    const collections = await ctx.db
      .query("groupCollections")
      .withIndex("by_group", (q) => q.eq("groupId", args.groupId))
      .take(200);
    for (const c of collections) await ctx.db.delete("groupCollections", c._id);
    for (const status of ["open", "resolved"] as const) {
      const reports = await ctx.db
        .query("reports")
        .withIndex("by_group_and_status", (q) => q.eq("groupId", args.groupId).eq("status", status))
        .take(500);
      for (const r of reports) await ctx.db.delete("reports", r._id);
    }
    const threads = await ctx.db.query("groupThreads").withIndex("by_group_and_user", (q) => q.eq("groupId", args.groupId)).take(1000);
    for (const t of threads) await ctx.db.delete("groupThreads", t._id);
    await ctx.db.delete("groups", args.groupId);
  },
});
