import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";

const scope = v.union(
  v.literal("page"),
  v.literal("project"),
  v.literal("selection"),
);
const level = v.union(
  v.literal("easy"),
  v.literal("medium"),
  v.literal("hard"),
);

export default defineSchema({
  ...authTables,

  projects: defineTable({
    ownerId: v.id("users"),
    title: v.string(),
    pageCount: v.number(),
    thumbnailId: v.optional(v.id("_storage")),
    chatThreadId: v.optional(v.string()), // @convex-dev/agent thread
    updatedAt: v.number(),
  }).index("by_owner", ["ownerId", "updatedAt"]),

  pages: defineTable({
    projectId: v.id("projects"),
    title: v.string(),
    order: v.string(), // fractional-indexing key
    data: v.optional(v.any()), // { strokes, texts } when small
    dataFileId: v.optional(v.id("_storage")), // used when the page is too big
    thumbnailId: v.optional(v.id("_storage")),
    imageId: v.optional(v.id("_storage")), // strokes-only PNG for OCR
    imageStrokesHash: v.optional(v.string()), // strokesHash the image was rendered from
    contentHash: v.string(), // strokes + texts
    strokesHash: v.optional(v.string()), // handwriting only: drives Vision OCR
    typedText: v.optional(v.string()), // text boxes, indexed without OCR
    updatedAt: v.number(),
  }).index("by_project_order", ["projectId", "order"]),

  pageExtractions: defineTable({
    pageId: v.id("pages"),
    projectId: v.id("projects"),
    text: v.string(), // typed text + OCR, what the AI reads
    ocrText: v.optional(v.string()), // handwriting OCR, reused when only typed text changes
    topics: v.array(v.string()),
    contentHash: v.string(), // page.contentHash this extraction was built from
    strokesHash: v.optional(v.string()), // page.strokesHash the OCR was run on
    status: v.union(
      v.literal("pending"),
      v.literal("done"),
      v.literal("failed"),
    ),
    error: v.optional(v.string()),
    jobId: v.optional(v.id("_scheduled_functions")),
  }).index("by_page", ["pageId"]),

  suggestions: defineTable({
    pageId: v.id("pages"),
    targetId: v.optional(v.string()),
    action: v.string(), // simplify | grammar | structure | improve | exam
    original: v.string(),
    proposed: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("accepted"),
      v.literal("rejected"),
    ),
  }).index("by_page_status", ["pageId", "status"]),

  quizzes: defineTable({
    projectId: v.id("projects"),
    scope,
    pageIds: v.array(v.id("pages")),
    difficulty: level,
    questions: v.array(
      v.object({
        type: v.union(
          v.literal("mcq"),
          v.literal("truefalse"),
          v.literal("short"),
        ),
        question: v.string(),
        options: v.optional(v.array(v.string())),
        answer: v.string(),
        topic: v.string(),
        sourcePageId: v.optional(v.id("pages")),
      }),
    ),
  }).index("by_project", ["projectId"]),

  quizAttempts: defineTable({
    quizId: v.id("quizzes"),
    projectId: v.id("projects"),
    userId: v.id("users"),
    answers: v.array(
      v.object({
        given: v.string(),
        correct: v.boolean(),
        feedback: v.optional(v.string()),
      }),
    ),
    score: v.number(),
  }).index("by_user_quiz", ["userId", "quizId"]),

  topicStats: defineTable({
    userId: v.id("users"),
    projectId: v.id("projects"),
    topic: v.string(),
    correct: v.number(),
    total: v.number(),
    level,
  }).index("by_user_project", ["userId", "projectId"]),

  flashcards: defineTable({
    projectId: v.id("projects"),
    pageId: v.optional(v.id("pages")),
    front: v.string(),
    back: v.string(),
    status: v.union(
      v.literal("new"),
      v.literal("learning"),
      v.literal("known"),
    ),
    nextReviewAt: v.number(),
  }).index("by_project_review", ["projectId", "nextReviewAt"]),

  revisionSheets: defineTable({
    projectId: v.id("projects"),
    scope,
    kind: v.union(v.literal("summary"), v.literal("revision")),
    content: v.string(),
  }).index("by_project", ["projectId"]),

  projectMembers: defineTable({
    projectId: v.id("projects"),
    userId: v.id("users"),
    role: v.union(
      v.literal("owner"),
      v.literal("editor"),
      v.literal("viewer"),
    ),
  })
    .index("by_project", ["projectId"])
    .index("by_user", ["userId"]),
});
