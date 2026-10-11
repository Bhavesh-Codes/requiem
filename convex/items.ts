import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

export const getRecords = query({
  handler: async (ctx) => {
    return await ctx.db.query("records").order("desc").take(50);
  },
});

export const addRecord = mutation({
  args: {
    title: v.string(),
    description: v.string(),
    status: v.string(),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("records", {
      title: args.title,
      description: args.description,
      status: args.status,
    });
  },
});