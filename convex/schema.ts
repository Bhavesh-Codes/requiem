import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  records: defineTable({
    title: v.string(),
    description: v.string(),
    status: v.string(),
    embedding: v.optional(v.array(v.float64())),
  }).vectorIndex("by_embedding", {
    vectorField: "embedding",
    dimensions: 768, // Standard dimensions for Google text-embedding-004
  }),
});