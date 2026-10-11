import { getAuthUserId } from "@convex-dev/auth/server";
import { QueryCtx, MutationCtx } from "./_generated/server";
import { Id, Doc } from "./_generated/dataModel";

export async function requireUser(ctx: QueryCtx | MutationCtx) {
  const userId = await getAuthUserId(ctx);
  if (userId === null) throw new Error("Not signed in");
  return userId;
}

export async function requireProject(
  ctx: QueryCtx | MutationCtx,
  projectId: Id<"projects">,
): Promise<{ userId: Id<"users">; project: Doc<"projects"> }> {
  const userId = await requireUser(ctx);
  const project = await ctx.db.get(projectId);
  if (!project || project.ownerId !== userId) {
    throw new Error("Project not found");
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
  if (!page) throw new Error("Page not found");
  const { userId, project } = await requireProject(ctx, page.projectId);
  return { userId, page, project };
}
