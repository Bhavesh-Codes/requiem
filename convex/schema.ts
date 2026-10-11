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
    // "snapshot": a frozen, read-only copy published to a group
    kind: v.optional(v.union(v.literal("personal"), v.literal("snapshot"))),
    snapshotOf: v.optional(v.id("projects")),
    groupId: v.optional(v.id("groups")),
    forkedFrom: v.optional(v.id("groupItems")),
    updatedAt: v.number(),
  }).index("by_owner", ["ownerId", "updatedAt"]),

  groups: defineTable({
    name: v.string(),
    description: v.string(),
    ownerId: v.id("users"),
    // public: anyone joins instantly; private: joining needs an admin's
    // approval (or the invite link)
    visibility: v.union(v.literal("public"), v.literal("private")),
    joinMode: v.optional(v.string()), // deprecated: joining follows visibility
    inviteCode: v.string(),
    memberCount: v.number(),
  })
    .index("by_invite_code", ["inviteCode"])
    .index("by_visibility", ["visibility"]),

  groupMembers: defineTable({
    groupId: v.id("groups"),
    userId: v.id("users"),
    role: v.union(
      v.literal("owner"),
      v.literal("admin"),
      v.literal("curator"),
      v.literal("member"),
    ),
    status: v.union(v.literal("pending"), v.literal("active")),
    // a member asking to become a curator
    curatorRequest: v.optional(v.object({ note: v.string(), at: v.number() })),
  })
    .index("by_group_and_status", ["groupId", "status"])
    .index("by_group_and_user", ["groupId", "userId"])
    .index("by_user", ["userId"]),

  groupItems: defineTable({
    groupId: v.id("groups"),
    snapshotProjectId: v.id("projects"), // frozen copy, read-only
    // author's project, for re-publishing; unset for files uploaded in the group
    sourceProjectId: v.optional(v.id("projects")),
    sourceId: v.optional(v.id("sources")), // set when a single PDF was shared
    kind: v.union(
      v.literal("notebook"),
      v.literal("pdf"),
      v.literal("image"),
      v.literal("document"),
    ),
    title: v.string(),
    pageCount: v.number(),
    submittedBy: v.id("users"),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("rejected"),
    ),
    reviewedBy: v.optional(v.id("users")),
    collectionId: v.optional(v.id("groupCollections")),
    pinned: v.boolean(),
    publishedAt: v.number(),
  })
    .index("by_group_and_status", ["groupId", "status"])
    .index("by_source_project", ["sourceProjectId"])
    .index("by_snapshot", ["snapshotProjectId"]),

  groupCollections: defineTable({
    groupId: v.id("groups"),
    name: v.string(),
    order: v.number(),
  }).index("by_group", ["groupId", "order"]),

  reports: defineTable({
    groupId: v.id("groups"),
    itemId: v.id("groupItems"),
    reportedBy: v.id("users"),
    reason: v.union(
      v.literal("copyright"),
      v.literal("inappropriate"),
      v.literal("other"),
    ),
    details: v.optional(v.string()),
    status: v.union(v.literal("open"), v.literal("resolved")),
  }).index("by_group_and_status", ["groupId", "status"]),

  // the members' discussion feed
  groupMessages: defineTable({
    groupId: v.id("groups"),
    userId: v.id("users"),
    body: v.string(),
    itemId: v.optional(v.id("groupItems")), // a library item it refers to
  }).index("by_group", ["groupId"]),

  // what happened in the group, newest first
  groupActivity: defineTable({
    groupId: v.id("groups"),
    actorId: v.id("users"),
    kind: v.union(
      v.literal("joined"),
      v.literal("published"),
      v.literal("quiz"),
      v.literal("role"),
    ),
    detail: v.string(), // item / quiz title, or the new role
    itemId: v.optional(v.id("groupItems")),
    quizId: v.optional(v.id("quizzes")),
    targetUserId: v.optional(v.id("users")),
  }).index("by_group", ["groupId"]),

  // one "ask the group library" conversation per member per group
  groupThreads: defineTable({
    groupId: v.id("groups"),
    userId: v.id("users"),
    threadId: v.string(),
  }).index("by_group_and_user", ["groupId", "userId"]),

  // An uploaded PDF, stored once and referenced by its pages.
  sources: defineTable({
    projectId: v.id("projects"),
    name: v.string(),
    storageId: v.id("_storage"),
    sha256: v.string(),
    pageCount: v.number(),
    kind: v.literal("pdf"),
    status: v.union(v.literal("uploading"), v.literal("ready")),
  })
    .index("by_project", ["projectId"])
    .index("by_sha256", ["sha256"]),

  pages: defineTable({
    projectId: v.id("projects"),
    title: v.string(),
    order: v.string(), // fractional-indexing key
    // { v: 2, strokes, texts } in page-width units (width = 1000)
    data: v.optional(v.any()),
    dataFileId: v.optional(v.id("_storage")), // used when the page is too big
    thumbnailId: v.optional(v.id("_storage")),
    // background layer
    background: v.optional(v.union(v.literal("blank"), v.literal("pdf"))),
    template: v.optional(
      v.union(v.literal("ruled"), v.literal("grid"), v.literal("dotted")),
    ),
    sourceId: v.optional(v.id("sources")),
    sourcePageIndex: v.optional(v.number()), // 0-based page in the PDF
    sourceHash: v.optional(v.string()), // PDF sha256 + page index
    sourceImageId: v.optional(v.id("_storage")), // render of a scanned PDF page, for OCR
    width: v.optional(v.number()), // physical size in PDF points
    height: v.optional(v.number()),
    // ink layer indexing
    imageId: v.optional(v.id("_storage")), // ink-only PNG for OCR
    imageStrokesHash: v.optional(v.string()), // inkHash the image was rendered from
    contentHash: v.string(), // background + strokes + texts
    strokesHash: v.optional(v.string()), // deprecated: replaced by inkHash
    inkHash: v.optional(v.string()), // ink that gets OCR'd
    typedText: v.optional(v.string()), // text boxes, indexed without OCR
    highlightText: v.optional(v.string()), // PDF text under highlighter strokes
    updatedAt: v.number(),
  }).index("by_project_order", ["projectId", "order"]),

  pageExtractions: defineTable({
    pageId: v.id("pages"),
    projectId: v.id("projects"),
    text: v.string(), // everything the AI reads for this page
    sourceText: v.optional(v.string()), // PDF page text (text layer or OCR)
    method: v.optional(v.union(v.literal("textlayer"), v.literal("vision"))),
    sourceHash: v.optional(v.string()), // page.sourceHash sourceText came from
    annotationText: v.optional(v.string()), // typed + handwritten + highlighted
    ocrText: v.optional(v.string()), // handwriting OCR, reused while ink is unchanged
    topics: v.array(v.string()),
    contentHash: v.string(), // page.contentHash this extraction was built from
    strokesHash: v.optional(v.string()), // deprecated: replaced by inkHash
    inkHash: v.optional(v.string()), // page.inkHash the OCR was run on
    status: v.union(
      v.literal("pending"),
      v.literal("done"),
      v.literal("failed"),
    ),
    error: v.optional(v.string()),
    jobId: v.optional(v.id("_scheduled_functions")),
    requestedAt: v.optional(v.number()),
  }).index("by_page", ["pageId"]),

  // AI refinements awaiting Accept / Reject; nothing changes before Accept
  suggestions: defineTable({
    pageId: v.id("pages"),
    projectId: v.optional(v.id("projects")),
    createdBy: v.optional(v.id("users")),
    targetKind: v.optional(v.union(v.literal("text"), v.literal("ink"))),
    targetId: v.optional(v.string()), // text box id, or "ink" for a stroke selection
    // where the selection was, so an accepted ink refinement is placed beside it
    anchor: v.optional(
      v.object({ x: v.number(), y: v.number(), w: v.number(), h: v.number() }),
    ),
    action: v.string(), // simplify | grammar | structure | improve | exam
    original: v.string(),
    proposed: v.string(),
    finalText: v.optional(v.string()), // what was accepted (after any edit)
    status: v.union(
      v.literal("pending"),
      v.literal("accepted"),
      v.literal("rejected"),
    ),
  }).index("by_page_status", ["pageId", "status"]),

  quizzes: defineTable({
    projectId: v.id("projects"), // for a group quiz: the item's snapshot
    groupId: v.optional(v.id("groups")), // set for quizzes shared with a group
    itemId: v.optional(v.id("groupItems")),
    createdBy: v.optional(v.id("users")),
    title: v.optional(v.string()),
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
        explanation: v.optional(v.string()),
        topic: v.string(),
        sourcePageId: v.optional(v.id("pages")),
      }),
    ),
  })
    .index("by_project", ["projectId"])
    .index("by_group", ["groupId"]),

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
    score: v.number(), // 0..1
    perTopic: v.optional(
      v.array(v.object({ topic: v.string(), correct: v.number(), total: v.number() })),
    ),
  })
    .index("by_user_quiz", ["userId", "quizId"])
    .index("by_quiz", ["quizId"])
    .index("by_user_project", ["userId", "projectId"]),

  topicStats: defineTable({
    userId: v.id("users"),
    projectId: v.id("projects"),
    topic: v.string(),
    correct: v.number(),
    total: v.number(),
    level,
  })
    .index("by_user_project", ["userId", "projectId"])
    .index("by_user_project_topic", ["userId", "projectId", "topic"]),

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
    pageId: v.optional(v.id("pages")), // for page-scope summaries
    title: v.optional(v.string()),
    createdBy: v.optional(v.id("users")),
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
