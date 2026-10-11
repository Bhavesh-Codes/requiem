import { query, mutation, MutationCtx, QueryCtx } from "./_generated/server";
import { v, ConvexError } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { requireUser, requireGroupPermission, userLabel, logActivity } from "./helpers";
import { removeItemCompletely } from "./groupItems";
import {
  GroupRole,
  ROLE_RANK,
  assignableRoles,
  can,
  canRemove,
} from "./lib/groupRoles";

const visibility = v.union(v.literal("public"), v.literal("private"));
const assignable = v.union(v.literal("admin"), v.literal("curator"), v.literal("member"));

function newInviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 8; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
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
  await logActivity(ctx, { groupId, actorId: userId, kind: "joined", detail: "" });
}

export const create = mutation({
  args: {
    name: v.string(),
    description: v.string(),
    visibility,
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

// Every group can be found. Public ones are joined in one click; private
// ones show only their name and description until an admin lets you in.
export const discover = query({
  args: { search: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const [publicGroups, privateGroups] = await Promise.all(
      (["public", "private"] as const).map((vis) =>
        ctx.db
          .query("groups")
          .withIndex("by_visibility", (q) => q.eq("visibility", vis))
          .take(100),
      ),
    );
    const term = args.search?.trim().toLowerCase() ?? "";
    const filtered = [...publicGroups, ...privateGroups].filter(
      (g) =>
        !term ||
        g.name.toLowerCase().includes(term) ||
        g.description.toLowerCase().includes(term),
    );
    const rows = await Promise.all(
      filtered.map(async (g) => {
        const m = await membershipOf(ctx, g._id, userId);
        return {
          _id: g._id,
          name: g.name,
          description: g.description,
          memberCount: g.memberCount,
          visibility: g.visibility,
          myStatus: m?.status ?? null,
        };
      }),
    );
    return rows.sort((a, b) => b.memberCount - a.memberCount);
  },
});

// Basic info for the join page.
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
    const m = await membershipOf(ctx, group._id, userId);
    return {
      _id: group._id,
      name: group.name,
      description: group.description,
      memberCount: group.memberCount,
      visibility: group.visibility,
      myStatus: m?.status ?? null,
    };
  },
});

// The group page header: requires membership.
export const get = query({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    const { group, membership } = await requireGroupPermission(ctx, args.groupId, "view");
    let reviewCount = 0;
    let requestCount = 0;
    if (can(membership.role, "moderate")) {
      const [items, reports] = await Promise.all([
        ctx.db
          .query("groupItems")
          .withIndex("by_group_and_status", (q) => q.eq("groupId", group._id).eq("status", "pending"))
          .take(100),
        ctx.db
          .query("reports")
          .withIndex("by_group_and_status", (q) => q.eq("groupId", group._id).eq("status", "open"))
          .take(100),
      ]);
      reviewCount = items.length + reports.length;
    }
    if (can(membership.role, "manageMembers")) {
      const [joins, active] = await Promise.all(
        (["pending", "active"] as const).map((status) =>
          ctx.db
            .query("groupMembers")
            .withIndex("by_group_and_status", (q) => q.eq("groupId", group._id).eq("status", status))
            .take(1000),
        ),
      );
      requestCount = joins.length + active.filter((m) => m.curatorRequest).length;
    }
    return {
      _id: group._id,
      name: group.name,
      description: group.description,
      visibility: group.visibility,
      memberCount: group.memberCount,
      // admins share the invite link; only the owner can reset it
      inviteCode: can(membership.role, "manageMembers") ? group.inviteCode : null,
      myRole: membership.role,
      myCuratorRequest: membership.curatorRequest ?? null,
      reviewCount,
      requestCount,
    };
  },
});

// Public: in immediately. Private: a request an admin approves.
export const join = mutation({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const group = await ctx.db.get(args.groupId);
    if (!group) throw new ConvexError("Group not found");
    const existing = await membershipOf(ctx, group._id, userId);
    if (existing?.status === "active") return "active";
    if (group.visibility === "private") {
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

export const cancelJoinRequest = mutation({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const m = await membershipOf(ctx, args.groupId, userId);
    if (m?.status === "pending") await ctx.db.delete("groupMembers", m._id);
  },
});

// An invite link comes from an admin, so it admits directly.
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
    const { group, membership } = await requireGroupPermission(ctx, args.groupId, "view");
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
    const { membership } = await requireGroupPermission(ctx, args.groupId, "view");
    const active = await ctx.db
      .query("groupMembers")
      .withIndex("by_group_and_status", (q) => q.eq("groupId", args.groupId).eq("status", "active"))
      .take(500);
    const rows = await Promise.all(
      active.map(async (m) => ({
        userId: m.userId,
        role: m.role,
        name: await userLabel(ctx, m.userId),
        isMe: m.userId === membership.userId,
        // what I may do to this person (empty for myself)
        assignable: m.userId === membership.userId ? [] : assignableRoles(membership.role, m.role),
        removable: m.userId !== membership.userId && canRemove(membership.role, m.role),
      })),
    );
    return rows.sort(
      (a, b) => ROLE_RANK[b.role] - ROLE_RANK[a.role] || a.name.localeCompare(b.name),
    );
  },
});

// Join requests (private groups) and curator requests, for admins.
export const listRequests = query({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    await requireGroupPermission(ctx, args.groupId, "manageMembers");
    const [pending, active] = await Promise.all(
      (["pending", "active"] as const).map((status) =>
        ctx.db
          .query("groupMembers")
          .withIndex("by_group_and_status", (q) => q.eq("groupId", args.groupId).eq("status", status))
          .take(1000),
      ),
    );
    return {
      joins: await Promise.all(
        pending.map(async (m) => ({
          userId: m.userId,
          name: await userLabel(ctx, m.userId),
          at: m._creationTime,
        })),
      ),
      curators: await Promise.all(
        active
          .filter((m) => m.curatorRequest)
          .map(async (m) => ({
            userId: m.userId,
            name: await userLabel(ctx, m.userId),
            note: m.curatorRequest!.note,
            at: m.curatorRequest!.at,
          })),
      ),
    };
  },
});

export const respondToJoin = mutation({
  args: { groupId: v.id("groups"), userId: v.id("users"), approve: v.boolean() },
  handler: async (ctx, args) => {
    await requireGroupPermission(ctx, args.groupId, "manageMembers");
    const m = await membershipOf(ctx, args.groupId, args.userId);
    if (!m || m.status !== "pending") throw new ConvexError("No pending request");
    if (args.approve) await addActiveMember(ctx, args.groupId, args.userId, m);
    else await ctx.db.delete("groupMembers", m._id);
  },
});

// A member asks to publish without review.
export const requestCurator = mutation({
  args: { groupId: v.id("groups"), note: v.string() },
  handler: async (ctx, args) => {
    const { membership } = await requireGroupPermission(ctx, args.groupId, "view");
    if (membership.role !== "member") throw new ConvexError("You can already publish without review");
    await ctx.db.patch("groupMembers", membership._id, {
      curatorRequest: { note: args.note.trim().slice(0, 500), at: Date.now() },
    });
  },
});

export const cancelCuratorRequest = mutation({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    const { membership } = await requireGroupPermission(ctx, args.groupId, "view");
    await ctx.db.patch("groupMembers", membership._id, { curatorRequest: undefined });
  },
});

export const respondToCurator = mutation({
  args: { groupId: v.id("groups"), userId: v.id("users"), approve: v.boolean() },
  handler: async (ctx, args) => {
    const { userId } = await requireGroupPermission(ctx, args.groupId, "manageMembers");
    const m = await membershipOf(ctx, args.groupId, args.userId);
    if (!m || m.status !== "active" || !m.curatorRequest) throw new ConvexError("No pending request");
    if (args.approve && m.role === "member") {
      await ctx.db.patch("groupMembers", m._id, { role: "curator", curatorRequest: undefined });
      await logActivity(ctx, {
        groupId: args.groupId,
        actorId: userId,
        kind: "role",
        detail: "curator",
        targetUserId: m.userId,
      });
    } else {
      await ctx.db.patch("groupMembers", m._id, { curatorRequest: undefined });
    }
  },
});

// Owner: remove anyone but themselves. Admin: remove curators and members.
export const removeMember = mutation({
  args: { groupId: v.id("groups"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const { group, membership } = await requireGroupPermission(ctx, args.groupId, "manageMembers");
    const target = await membershipOf(ctx, args.groupId, args.userId);
    if (!target || target.status !== "active") throw new ConvexError("Not a member");
    if (!canRemove(membership.role, target.role)) {
      throw new ConvexError(`You can't remove a group ${target.role}`);
    }
    await ctx.db.delete("groupMembers", target._id);
    await ctx.db.patch("groups", group._id, { memberCount: Math.max(1, group.memberCount - 1) });
  },
});

// Owner: appoint admins, curators, members. Admin: curators and members.
// Revoking a curator doesn't undo their past approvals.
export const setRole = mutation({
  args: { groupId: v.id("groups"), userId: v.id("users"), role: assignable },
  handler: async (ctx, args) => {
    const { userId, membership } = await requireGroupPermission(ctx, args.groupId, "manageMembers");
    const target = await membershipOf(ctx, args.groupId, args.userId);
    if (!target || target.status !== "active") throw new ConvexError("Not a member");
    if (target.userId === userId) throw new ConvexError("You can't change your own role");
    if (!assignableRoles(membership.role, target.role).includes(args.role as GroupRole)) {
      throw new ConvexError(
        target.role === "owner"
          ? "Use transfer ownership instead"
          : "You don't have permission to give that role",
      );
    }
    if (target.role === args.role) return;
    await ctx.db.patch("groupMembers", target._id, {
      role: args.role,
      // becoming a curator (or more) settles any pending request
      curatorRequest: args.role === "member" ? target.curatorRequest : undefined,
    });
    await logActivity(ctx, {
      groupId: args.groupId,
      actorId: userId,
      kind: "role",
      detail: args.role,
      targetUserId: target.userId,
    });
  },
});

export const transferOwnership = mutation({
  args: { groupId: v.id("groups"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const { membership } = await requireGroupPermission(ctx, args.groupId, "settings");
    const target = await membershipOf(ctx, args.groupId, args.userId);
    if (!target || target.status !== "active" || target.userId === membership.userId) {
      throw new ConvexError("Pick another active member");
    }
    await ctx.db.patch("groupMembers", target._id, { role: "owner", curatorRequest: undefined });
    await ctx.db.patch("groupMembers", membership._id, { role: "admin" });
    await ctx.db.patch("groups", args.groupId, { ownerId: target.userId });
  },
});

export const updateSettings = mutation({
  args: {
    groupId: v.id("groups"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    visibility: v.optional(visibility),
  },
  handler: async (ctx, args) => {
    const { group } = await requireGroupPermission(ctx, args.groupId, "settings");
    const patch: Partial<Doc<"groups">> = {};
    if (args.name !== undefined) {
      const name = args.name.trim().slice(0, 80);
      if (!name) throw new ConvexError("Give the group a name");
      patch.name = name;
    }
    if (args.description !== undefined) patch.description = args.description.trim().slice(0, 500);
    if (args.visibility) patch.visibility = args.visibility;
    await ctx.db.patch("groups", args.groupId, patch);
    // going public: anyone may join now, so waiting requests are let in
    if (args.visibility === "public" && group.visibility === "private") {
      const pending = await ctx.db
        .query("groupMembers")
        .withIndex("by_group_and_status", (q) => q.eq("groupId", args.groupId).eq("status", "pending"))
        .take(1000);
      for (const m of pending) await addActiveMember(ctx, args.groupId, m.userId, m);
    }
  },
});

export const regenerateInvite = mutation({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    await requireGroupPermission(ctx, args.groupId, "settings");
    const inviteCode = newInviteCode();
    await ctx.db.patch("groups", args.groupId, { inviteCode });
    return inviteCode;
  },
});

export const deleteGroup = mutation({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args) => {
    await requireGroupPermission(ctx, args.groupId, "settings");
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
    const messages = await ctx.db.query("groupMessages").withIndex("by_group", (q) => q.eq("groupId", args.groupId)).take(5000);
    for (const m of messages) await ctx.db.delete("groupMessages", m._id);
    const activity = await ctx.db.query("groupActivity").withIndex("by_group", (q) => q.eq("groupId", args.groupId)).take(5000);
    for (const a of activity) await ctx.db.delete("groupActivity", a._id);
    const quizzes = await ctx.db.query("quizzes").withIndex("by_group", (q) => q.eq("groupId", args.groupId)).take(500);
    for (const quiz of quizzes) {
      const attempts = await ctx.db.query("quizAttempts").withIndex("by_quiz", (q) => q.eq("quizId", quiz._id)).take(2000);
      for (const a of attempts) await ctx.db.delete("quizAttempts", a._id);
      await ctx.db.delete("quizzes", quiz._id);
    }
    await ctx.db.delete("groups", args.groupId);
  },
});
