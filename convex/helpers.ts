import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import { QueryCtx, MutationCtx } from "./_generated/server";
import { Id, Doc } from "./_generated/dataModel";
import {
  GroupRole,
  Permission,
  PERMISSIONS,
  ROLE_LABEL,
  can,
  roleAtLeast,
} from "./lib/groupRoles";

export async function requireUser(ctx: QueryCtx | MutationCtx) {
  const userId = await getAuthUserId(ctx);
  if (userId === null) throw new ConvexError("Not signed in");
  return userId;
}

// Owner access to a personal project (editing). Snapshots published to a
// group are read-only for everyone, including their author.
export async function requireProject(
  ctx: QueryCtx | MutationCtx,
  projectId: Id<"projects">,
): Promise<{ userId: Id<"users">; project: Doc<"projects"> }> {
  const userId = await requireUser(ctx);
  const project = await ctx.db.get(projectId);
  if (!project || project.ownerId !== userId || project.kind === "snapshot") {
    throw new ConvexError("Project not found");
  }
  return { userId, project };
}

export async function requirePage(
  ctx: QueryCtx | MutationCtx,
  pageId: Id<"pages">,
): Promise<{
  userId: Id<"users">;
  page: Doc<"pages">;
  project: Doc<"projects">;
}> {
  const page = await ctx.db.get(pageId);
  if (!page) throw new ConvexError("Page not found");
  const { userId, project } = await requireProject(ctx, page.projectId);
  return { userId, page, project };
}

// --- groups -----------------------------------------------------------------

export async function userLabel(ctx: QueryCtx, userId: Id<"users">) {
  const user = await ctx.db.get(userId);
  return user?.name ?? user?.email ?? "Unknown user";
}

export async function logActivity(
  ctx: MutationCtx,
  entry: Omit<Doc<"groupActivity">, "_id" | "_creationTime">,
) {
  await ctx.db.insert("groupActivity", entry);
}

export type { GroupRole } from "./lib/groupRoles";
export { roleAtLeast } from "./lib/groupRoles";

// The one permission check for groups: the caller must be an active member
// with at least `minRole`. Used by every group query, mutation and action.
export async function requireGroupRole(
  ctx: QueryCtx | MutationCtx,
  groupId: Id<"groups">,
  minRole: GroupRole,
): Promise<{
  userId: Id<"users">;
  group: Doc<"groups">;
  membership: Doc<"groupMembers">;
}> {
  const userId = await requireUser(ctx);
  const group = await ctx.db.get(groupId);
  if (!group) throw new ConvexError("Group not found");
  const membership = await ctx.db
    .query("groupMembers")
    .withIndex("by_group_and_user", (q) =>
      q.eq("groupId", groupId).eq("userId", userId),
    )
    .unique();
  if (
    !membership ||
    membership.status !== "active" ||
    !roleAtLeast(membership.role, minRole)
  ) {
    throw new ConvexError(
      minRole === "member"
        ? "You're not a member of this group"
        : `Only a group ${ROLE_LABEL[minRole].toLowerCase()}${minRole === "owner" ? "" : " or above"} can do this`,
    );
  }
  return { userId, group, membership };
}

// Same check, phrased as a permission from the role table.
export async function requireGroupPermission(
  ctx: QueryCtx | MutationCtx,
  groupId: Id<"groups">,
  permission: Permission,
) {
  return await requireGroupRole(ctx, groupId, PERMISSIONS[permission].min);
}

// Read access to a group item's snapshot: approved items for members;
// pending/rejected ones only for moderators and the submitter.
export async function requireItemRead(
  ctx: QueryCtx | MutationCtx,
  itemId: Id<"groupItems">,
) {
  const item = await ctx.db.get(itemId);
  if (!item) throw new ConvexError("Item not found");
  const access = await requireGroupPermission(ctx, item.groupId, "view");
  if (
    item.status !== "approved" &&
    item.submittedBy !== access.userId &&
    !can(access.membership.role, "moderate")
  ) {
    throw new ConvexError("This item hasn't been approved yet");
  }
  return { ...access, item };
}
