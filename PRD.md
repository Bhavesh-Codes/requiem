# Interactive AI Learning Canvas — PRD

Oct 11, 2026 · @mahi

## Overview

We are building a web-based study notebook where students write and draw notes on an HTML canvas, organise them into multi-page projects, and revise with an AI assistant that answers only from their own notes, using RAG.

**Problem.** Students spread notes across notebooks, PDFs, docs and drawing apps. Revising means rebuilding summaries, practice questions and clearer explanations by hand. Generic AI chatbots don't help much, because they answer from the internet, not from what the student actually wrote.

**Product.** One place to take notes (handwritten + typed), keep them organised by subject, export them as PDF, and turn them into summaries, quizzes, flashcards and revision sheets. Every AI answer is grounded in the notes, cites the page it came from, and says clearly when the notes don't cover something.

**Target users.** College and school students who take handwritten or typed notes and revise for exams. A typical user is an engineering student keeping one project per subject (e.g. "DBMS Unit 3") with 10–40 pages each.

**Problem statement.** TE/BE Gen AI — Interactive AI Learning Canvas.

## Goals and scope

The goal is to ship every requirement in the problem statement plus all five brownie-point features, with RAG grounding as a must-have. Real-time collaboration and LiveKit calling come only after that is done.

**Goals**

1. A smooth canvas note editor (pen, eraser, text, colours, undo/redo, autosave) built on the raw HTML Canvas API.
2. Projects with multiple pages: add, rename, delete, reorder, switch, and export the whole project to PDF in order.
3. An AI assistant that works on the current page or the whole project, grounded through RAG, with page citations and a clear "not in your notes" response.
4. Summaries, quizzes (MCQ, true/false, short answer) and content refinement, where nothing is replaced without the user accepting it.
5. All brownie points: flashcards, adaptive quiz, smart revision sheet, selected-content assistance, personalised learning.

**In scope (in build order)**

- Core PS requirements: canvas, projects/pages, PDF export, AI assistant, summary, quiz, refine.
- RAG pipeline: handwriting extraction with Gemini Vision, embeddings, Convex vector search.
- All brownie-point features.
- Real-time collaboration (shared canvas, presence, sharing with roles), after the above.
- LiveKit video, audio and screen share, last.

**Out of scope**

- Native mobile apps (the web app should still work on tablets).
- Importing existing PDFs or images as pages (possible stretch goal if time remains).
- Offline mode.
- Paid AI providers; everything runs on free tiers.

## Tech stack

Next.js and Convex (with Convex Auth) are already set up. Everything else below still needs to be installed. All AI runs on free tiers: Gemini for LLM, vision and embeddings, with Groq as a text-only fallback.

| Layer | Technology | Purpose | Status |
| --- | --- | --- | --- |
| Framework | Next.js (App Router) + TypeScript | Frontend, routing, server route handlers | Done |
| Backend + DB | Convex | Database, server functions, real-time queries | Done |
| Auth | Convex Auth | Email/password + Google OAuth sign-in | To setup |
| Vector DB | Convex vector index | Stores embeddings, filtered search by project/page | To set up |
| File storage | Convex file storage | Page images, large stroke data, thumbnails | To set up |
| Styling | Tailwind CSS | Utility styling | To install |
| Components | shadcn/ui + lucide-react | Buttons, dialogs, sheets, tabs, icons | To install |
| Animation | framer-motion | Panels, flashcard flips, transitions | To install |
| Toasts | sonner | Save, index and error notifications | To install |
| Validation | zod | Schemas for AI structured output and inputs | To install |
| Canvas | HTML Canvas API (raw) | Drawing engine, as the PS requires | Build ourselves |
| Stroke smoothing | perfect-freehand | Natural, pressure-aware handwriting strokes | To install |
| Editor state | zustand | Tool, colour, size, selection, undo/redo stack | To install |
| Drag and drop | @dnd-kit/core + @dnd-kit/sortable | Reorder pages in the sidebar | To install |
| Page ordering | fractional-indexing | Reorder by updating one row, not all | To install |
| PDF export | jsPDF | Render pages at 2–3x and build the PDF in order | To install |
| AI SDK | Vercel AI SDK (ai + @ai-sdk/google + @ai-sdk/groq) | One API for chat, streaming, generateObject | To install |
| LLM (text) | Groq `openai/gpt-oss-120b` (free tier) | Chat, quiz, summary, refine | Done |
| Vision OCR | Groq `qwen/qwen3.8-27b` (free tier) | Handwriting and scanned-PDF OCR | Done |
| Embeddings | Gemini Embedding 2 (`gemini-embedding-2`, 768 dims, free tier) | All vectors; never mixed with another model | Done |
| LLM fallback | Next Groq model, then Gemini `gemini-3.8-flash` | Only when every earlier model is rate-limited; add OpenRouter etc. in `convex/ai/models.ts` | Done |
| PDF | pdfjs-dist 6.3 | Render PDF pages, read the text layer | Done |
| Queue | @convex-dev/workpool | Throttled indexing (2 at a time, retry on 429) | Done |
| RAG | @convex-dev/rag | Chunking, embedding, namespaces, filtered search | To install |
| Chat agent | @convex-dev/agent | Streaming chat, threads, message history | To install |
| Markdown + math | react-markdown + remark-math + rehype-katex + katex | Render AI answers with formulas | To install |
| Hosting | Vercel + Convex Cloud | Deploy frontend and backend | Later |
| Collaboration (later) | Yjs (+ Convex sync) | Simultaneous editing on one canvas | Phase 5 |
| Calling (last) | LiveKit (livekit-server-sdk + @livekit/components-react) | Video, audio, screen share | Phase 6 |

**Key rules**

- Embeddings come from Gemini only. If we fell back to another embedding model, its vectors would not match the stored ones and search would break. LLM calls go to Groq; the model chain in `convex/ai/models.ts` falls back between models only on rate limits.
- The Convex `vectorIndex` dimensions must match the Gemini embedding output dimension exactly. We fix this to one value (768) and use it everywhere.
- The free tier lets Google use inputs for training, so demo with sample notes, not private data.

## Feature requirements

The app has seven feature areas. Areas 1–6 are required by the PS (or are brownie points). Area 7 is our own addition and comes last.

### 1. Auth and dashboard

- Sign up and sign in with email/password and Google (Convex Auth).
- Protected routes: everything except the landing and auth pages needs a signed-in user.
- Dashboard lists the user's projects as cards: title, page count, last edited, first-page thumbnail.
- Create, rename and delete a project from the dashboard. Delete asks for confirmation.
- Search projects by title.

### 2. Canvas note editor

Built on the raw HTML Canvas API, with perfect-freehand for smooth strokes. Pages are stored as vector data, not images.

- **Tools:** pen, highlighter (semi-transparent), eraser, text, select/move, pan.
- **Pen properties:** colour palette plus a custom colour, and stroke thickness (at least 3 presets plus a slider).
- **Eraser:** stroke eraser (removes a whole stroke on touch). Pixel/partial eraser is optional.
- **Text tool:** click to place a text box, type, then edit, move, resize and delete it later. Font size and colour are adjustable.
- **Select tool:** lasso or box-select strokes and text, then move or delete them. The same selection feeds the AI ("Selected content assistance", area 5).
- **Undo/redo:** Ctrl+Z / Ctrl+Shift+Z, at least 50 steps per page session.
- **Autosave:** saves to Convex about 1.5 s after the last change, with a visible status ("Saving…" / "Saved").
- **Input:** mouse, touch and stylus through Pointer Events. Stylus pressure is used when available.
- **Canvas size:** fixed A4-ratio page, so PDF export matches what the user sees. Zoom in/out is supported.
- **Page data format:** `{ strokes: [{ id, tool, color, size, points: [x, y, pressure][] }], texts: [{ id, x, y, w, h, content, fontSize, color }] }`.
- **Size guard:** points are simplified before saving to stay under Convex's 1 MB document limit. If a page is still large, its JSON goes to Convex file storage and the page row keeps only the file reference.

### 3. Projects and multi-page management

- A project contains an ordered list of pages, shown in a left sidebar with thumbnails.
- Add a page (at the end or after the current one), rename it, delete it (with confirmation), and duplicate it (optional).
- Drag-to-reorder pages with @dnd-kit. Order is stored with fractional indexing.
- Switch pages by clicking a thumbnail, or with keyboard shortcuts (PageUp / PageDown).
- Reopening a project restores every page exactly as it was left.
- Thumbnails regenerate after each save.

### 4. PDF export

- An "Export PDF" button on the project exports all pages in their current order.
- Each page is rendered to an offscreen canvas at 2–3x resolution on a white background, then added as one A4 page with jsPDF.
- Typed text and handwriting both appear. File name = project title.
- A progress toast is shown for large projects.

### 5. AI study assistant

A right-hand panel with a chat and quick-action buttons. Everything is grounded in the user's notes through RAG (see the RAG pipeline section).

**Scope switch.** Every AI action has a toggle: *This page* / *Whole project* / *Selection* (when something is selected on the canvas).

**Q&A chat**

- Ask questions about the notes. Answers stream in.
- Every answer cites its sources as page chips (e.g. "Page 3"). Clicking a chip jumps to that page.
- If retrieval finds nothing relevant (top similarity score below the threshold), the assistant replies that the notes don't cover this, without calling the LLM. It may offer to explain from general knowledge, clearly labelled as such.
- Chat history is saved per project.

**Concept explanation.** "Explain this concept" explains a term or topic using the student's own notes as the base, in simpler words.

**Summary.** Summarise the current page or the whole project. Output: short overview, key points, key terms. The result can be saved or inserted as a new page.

**Quiz generator**

- Choose scope, number of questions (5–20), question types (MCQ, true/false, short answer) and difficulty (easy/medium/hard).
- Questions are generated as structured JSON with zod (`generateObject`). Each one stores its topic tag and source page.
- The user takes the quiz in an interactive UI. MCQ and true/false are auto-graded. Short answers are graded by the AI against the notes, with feedback.
- Results are saved (score, per-topic correctness), which feeds the adaptive quiz and personalised learning.

**Content refinement**

- Actions: simplify, fix grammar, structure into points or a table, improve an answer, make it exam-ready.
- The output appears as a **suggestion card** showing the original next to the proposed version.
- The user picks **Accept**, **Reject** or **Edit then accept**. Nothing changes before Accept.
- Accept on typed text replaces that text box. Accept on handwritten content inserts a new typed text block next to it (or adds a new page), because handwriting cannot be rewritten in place. The original is kept.
- Every accepted change can be undone.

### 6. Brownie-point features

**AI flashcards**

- Generate a deck from a page or project (front = question or term, back = answer), each card linked to its source page.
- Flip-card UI with framer-motion. Mark each card *Know it* / *Still learning*.
- Simple spaced repetition: cards marked *Still learning* come back sooner.

**Adaptive quiz**

- The user picks a starting difficulty.
- Per-topic accuracy is tracked. Topics above 80% move up a difficulty level; topics below 50% move down and appear more often.
- The next quiz is weighted towards weak topics.

**Smart revision mode**

- One click generates a one-page revision sheet for the whole project: key concepts, definitions, formulas, likely exam questions.
- The sheet is viewable in the app and exportable as PDF.

**Selected-content assistance**

- Lasso any part of the canvas, then Explain / Summarise / Improve only that part.
- The selection's strokes are rendered to an image (and its typed text extracted) and sent with the request. Improve follows the same accept/reject flow.

**Personalised learning**

- A "My progress" panel per project: accuracy per topic, weak topics, quizzes taken.
- Recommendations: "Revise these topics", links to the pages that cover them, and a one-click quiz on weak topics only.

### 7. Our additions (after the core)

**Real-time collaboration (Phase 5)**

- Share a project by invite link with roles: owner, editor, viewer.
- Several users draw on the same page at once without overwriting each other (Yjs or Convex reactive sync).
- Presence: live cursors with names, and avatars of who is on which page.

**LiveKit calling (Phase 6)**

- Start a call inside a project room: video, audio, screen share.
- Room tokens are generated on the server with livekit-server-sdk. The call UI uses @livekit/components-react.

## Architecture and RAG pipeline

Next.js renders the UI, Convex stores pages and vectors, and Convex actions call Gemini. A page is re-indexed only when its content changes, and a weak match is stopped before any LLM call.

&#91;embedded content: RAG pipeline · indexing and answering\]

The top row runs in the background after each save. The bottom row runs on every question and reads from the shared Convex vector index.

**How the parts talk**

- **Next.js client:** canvas engine, page sidebar and AI panel. It uses Convex `useQuery` / `useMutation` / `useAction`, so the UI updates live.
- **Convex mutations:** save pages, reorder, accept/reject suggestions. Each save schedules indexing with `ctx.scheduler.runAfter`.
- **Convex actions:** every Gemini/Groq call, plus vector search (vector search only runs inside actions).
- **`convex/ai/models.ts`:** one place that picks Gemini first and falls back to Groq for text when Gemini returns 429.

**Indexing, step by step**

Autosave and indexing are decoupled, so steady handwriting doesn't burn the free-tier quota. Autosave (every ~1.5 s) stores the page, a thumbnail, and two hashes: `contentHash` (strokes + text) and `strokesHash` (handwriting only), plus the typed text. Indexing runs only after ~45 s idle, on page switch / leaving the project, when a stale page is opened, or on **Index now**. Each page shows its status ("AI is up to date" / "Reading page…" / "Not read yet" / "Reading failed").

1. On an index trigger, the client flushes the save, then — only if the handwriting changed since the last OCR — renders the strokes (white background, cropped to the ink, ~1500 px wide) and uploads it. Rendering happens in the browser because Convex actions have no canvas.
2. `indexing.request` checks `contentHash` against `pageExtractions`: if current, it stops with zero API calls. Otherwise it schedules the action with a 2 s server-side debounce (a newer request cancels the pending job).
3. The action reuses the previous OCR when `strokesHash` is unchanged, so editing a text box never triggers a Vision call. Hashes use a canonical (sorted-key) form because Convex doesn't preserve object key order.
4. Gemini Vision reads the image and returns zod-validated JSON: `{ text, diagrams[], formulas[], topics[] }`. Typed text boxes are added directly, with no OCR.
5. The RAG component indexes the text with namespace = projectId and key = pageId, so re-indexing replaces the page's old chunks. Deleting a page deletes its chunks.

**Answering, step by step**

1. **Page scope:** the page's full extracted text is sent directly, since it is small. **Project scope:** vector search returns the top 8 chunks in the project namespace. **Selection:** the lasso image and its typed text are sent directly.
2. Notes are embedded as `RETRIEVAL_DOCUMENT` and questions as `RETRIEVAL_QUERY`, and each chunk is prefixed with its page title and topic tags. Two score bands (in `convex/rag.ts`): below **0.66** the app replies that the notes don't cover this, without calling the LLM; between **0.66 and 0.74** the LLM gets the chunks with an instruction to reply "not in your notes" if they don't actually answer it; above that it answers normally. Measured so far: an on-topic question scored 0.72, "What is Kubernetes?" 0.54. Keep tuning on real handwritten pages.
3. Otherwise Gemini answers with a strict prompt: use only the given notes, cite pages as \[Page N\], and say so when something is missing.
4. Summaries, quizzes, flashcards and revision sheets on project scope use **all** page extractions instead of top-k, because they need full coverage. If a project is too large for one call, it is processed page by page and merged.

## Data model (Convex)

The app needs 10 tables of our own. Chunks and vectors are managed by the @convex-dev/rag component, and chat threads and messages by @convex-dev/agent, so they are not defined here.

| Table | What it stores | Key fields | Indexes |
| --- | --- | --- | --- |
| projects | A notebook / subject | ownerId, title, pageCount, thumbnailId, updatedAt | by\_owner |
| pages | One canvas page | projectId, title, order (fractional key), data (strokes + texts) or dataFileId, thumbnailId, contentHash, updatedAt | by\_project\_order |
| pageExtractions | OCR + text output per page | pageId, projectId, text, topics\[\], contentHash, status (pending / done / failed) | by\_page |
| suggestions | Pending AI refinements | pageId, targetId (text box or selection), action, original, proposed, status (pending / accepted / rejected) | by\_page\_status |
| quizzes | A generated quiz | projectId, scope, pageIds\[\], difficulty, questions\[\] (type, question, options, answer, topic, sourcePageId) | by\_project |
| quizAttempts | One attempt at a quiz | quizId, userId, answers\[\], score, perTopic\[\] | by\_user\_quiz |
| topicStats | Running accuracy per topic | userId, projectId, topic, correct, total, level (easy / medium / hard) | by\_user\_project |
| flashcards | A single flashcard | projectId, pageId, front, back, status (new / learning / known), nextReviewAt | by\_project\_review |
| revisionSheets | Saved summaries and revision sheets | projectId, scope, kind (summary / revision), content (markdown) | by\_project |
| projectMembers | Sharing, used from Phase 5 | projectId, userId, role (owner / editor / viewer) | by\_project, by\_user |

**Starter `convex/schema.ts`** (merge with the auth tables already in the repo):

```ts
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";

const scope = v.union(v.literal("page"), v.literal("project"), v.literal("selection"));
const level = v.union(v.literal("easy"), v.literal("medium"), v.literal("hard"));

export default defineSchema({
  ...authTables,

  projects: defineTable({
    ownerId: v.id("users"),
    title: v.string(),
    pageCount: v.number(),
    thumbnailId: v.optional(v.id("_storage")),
    updatedAt: v.number(),
  }).index("by_owner", ["ownerId", "updatedAt"]),

  pages: defineTable({
    projectId: v.id("projects"),
    title: v.string(),
    order: v.string(), // fractional-indexing key
    data: v.optional(v.any()), // { strokes, texts } when small
    dataFileId: v.optional(v.id("_storage")), // used when the page is too big
    thumbnailId: v.optional(v.id("_storage")),
    contentHash: v.string(),
    updatedAt: v.number(),
  }).index("by_project_order", ["projectId", "order"]),

  pageExtractions: defineTable({
    pageId: v.id("pages"),
    projectId: v.id("projects"),
    text: v.string(),
    topics: v.array(v.string()),
    contentHash: v.string(),
    status: v.union(v.literal("pending"), v.literal("done"), v.literal("failed")),
  }).index("by_page", ["pageId"]),

  suggestions: defineTable({
    pageId: v.id("pages"),
    targetId: v.optional(v.string()),
    action: v.string(), // simplify | grammar | structure | improve | exam
    original: v.string(),
    proposed: v.string(),
    status: v.union(v.literal("pending"), v.literal("accepted"), v.literal("rejected")),
  }).index("by_page_status", ["pageId", "status"]),

  quizzes: defineTable({
    projectId: v.id("projects"),
    scope,
    pageIds: v.array(v.id("pages")),
    difficulty: level,
    questions: v.array(v.object({
      type: v.union(v.literal("mcq"), v.literal("truefalse"), v.literal("short")),
      question: v.string(),
      options: v.optional(v.array(v.string())),
      answer: v.string(),
      topic: v.string(),
      sourcePageId: v.optional(v.id("pages")),
    })),
  }).index("by_project", ["projectId"]),

  quizAttempts: defineTable({
    quizId: v.id("quizzes"),
    userId: v.id("users"),
    answers: v.array(v.object({ given: v.string(), correct: v.boolean(), feedback: v.optional(v.string()) })),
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
    status: v.union(v.literal("new"), v.literal("learning"), v.literal("known")),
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
    role: v.union(v.literal("owner"), v.literal("editor"), v.literal("viewer")),
  }).index("by_project", ["projectId"]).index("by_user", ["userId"]),
});
```

The RAG component is set up with one namespace per project, a `pageId` filter, and 768-dimension Gemini embeddings.

## Setup and folder structure

The repo currently has Next.js, Convex and Convex Auth. Run the commands below once on the main branch, push, and have everyone pull before starting Phase 1.

**1. Install packages**

```bash
# UI + utilities
npm i framer-motion sonner zod zustand lucide-react

# Canvas + pages + PDF
npm i perfect-freehand @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities fractional-indexing jspdf

# AI + RAG
npm i ai @ai-sdk/google @ai-sdk/groq @convex-dev/rag @convex-dev/agent

# Markdown + math rendering
npm i react-markdown remark-math rehype-katex katex
```

**2. Tailwind + shadcn/ui** (skip Tailwind if it was already chosen in create-next-app)

```bash
npx shadcn@latest init
npx shadcn@latest add button input dialog dropdown-menu sheet tabs tooltip card badge progress scroll-area separator textarea slider popover skeleton sonner
```

**3. Register Convex components** — create `convex/convex.config.ts`:

```ts
import { defineApp } from "convex/server";
import rag from "@convex-dev/rag/convex.config";
import agent from "@convex-dev/agent/convex.config";

const app = defineApp();
app.use(rag);
app.use(agent);
export default app;
```

**4. API keys.** AI calls run inside Convex actions, so keys go in the Convex environment, not `.env.local`. Each teammate uses their own Gemini key on their own dev deployment to spread the free-tier quota.

```bash
npx convex env set GOOGLE_GENERATIVE_AI_API_KEY your_gemini_key
npx convex env set GROQ_API_KEY your_groq_key
```

**5. Folder structure**

```text
app/
  (auth)/sign-in/page.tsx
  (app)/dashboard/page.tsx              # project list
  (app)/project/[projectId]/page.tsx    # editor + page sidebar + AI panel
  (app)/project/[projectId]/quiz/[quizId]/page.tsx
  (app)/project/[projectId]/flashcards/page.tsx
  (app)/project/[projectId]/progress/page.tsx
  layout.tsx
components/
  ui/                    # shadcn
  canvas/                # CanvasBoard, Toolbar, TextBox, SelectionLayer
  pages/                 # PageSidebar, PageThumbnail, SortablePage
  ai/                    # AIPanel, ChatMessage, SourceChip, ScopeToggle, SuggestionCard
  quiz/                  # QuizBuilder, QuizPlayer, QuizResult
  flashcards/            # FlashcardDeck, Flashcard
  progress/              # TopicStats, Recommendations
lib/
  canvas/                # engine: render, hit-test, erase, simplify, history (undo/redo)
  export/                # renderPageToImage, exportProjectPdf
  hash.ts                # content hash for pages
stores/
  editorStore.ts         # zustand: tool, color, size, selection, history
convex/
  schema.ts
  convex.config.ts
  auth.ts                # already there
  projects.ts            # CRUD
  pages.ts               # CRUD, reorder, save
  extraction.ts          # Gemini Vision OCR action
  rag.ts                 # indexing + search helpers
  chat.ts                # agent: grounded Q&A
  generate.ts            # summary, quiz, flashcards, revision sheet, refine
  suggestions.ts         # accept / reject
  progress.ts            # quiz attempts, topic stats, recommendations
  ai/models.ts           # Gemini + Groq fallback
  ai/prompts.ts          # all system prompts in one place
```

**Team rules.** One feature branch per feature, PRs into `main`, and `npx convex dev` running locally on each person's own dev deployment. Schema changes go through one PR at a time to avoid conflicts.

## Build phases

The build runs in eight phases. Phases 0–5 cover the full PS plus brownie points and end at a deployed, demo-ready app. Collaboration and LiveKit start only after that gate. No dates are set yet; add them once the deadline is fixed.

&#91;embedded content: build roadmap · 8 phases, 2 gates\]

Phase 2 is the critical one: nothing in Phase 3 or 4 is trustworthy until grounding passes its gate. Dashed phases are post-gate additions.

### Phase 0 — Setup and foundation

- [x] Install all packages (UI is hand-built with Tailwind; shadcn/ui not installed)
- [x] Convex Auth: email/password + Google (Google needs the Convex callback URL added in Google Cloud console)
- [x] Add `convex/convex.config.ts` with the RAG and agent components
- [x] Write `convex/schema.ts` and push
- [x] Set Gemini and Groq keys in each dev deployment's Convex env
- [x] App shell: protected routes, top bar, sign-out, Sonner toaster
- [ ] Light/dark theme
- [x] Route stubs: dashboard, project editor, quiz, flashcards, progress
- [x] `convex/ai/models.ts` with a Gemini call and Groq fallback, tested with one "hello" prompt

**Exit:** everyone can pull, run `npm run dev` + `npx convex dev`, sign in and see an empty dashboard.

### Phase 1 — Canvas editor, projects and PDF

- [x] Projects CRUD in Convex plus the dashboard grid (create, rename, delete with confirmation, search)
- [x] Pages CRUD plus the sidebar: add, rename, delete, switch, keyboard shortcuts
- [x] Drag-to-reorder with @dnd-kit and fractional-indexing
- [x] Canvas engine in `lib/canvas`: Pointer Events, perfect-freehand strokes, render loop with an offscreen cache
- [x] Tools: pen, highlighter, stroke eraser, colour and size, pan, zoom
- [x] Text tool: place, edit, move, resize, delete
- [x] Select tool: lasso or box, then move or delete
- [x] Undo/redo history in zustand
- [x] Autosave (about 1.5 s debounce), content hash, point simplification, file-storage fallback for big pages
- [x] Thumbnails generated on save
- [x] PDF export with jsPDF, in page order

**Exit:** create a 5-page project with handwriting and text, reorder it, refresh, everything is intact, and the PDF matches the screen.

### Phase 2 — RAG pipeline and grounded chat

- [x] Client renders the handwriting PNG on index trigger (idle / page switch / Index now), not on every save, and uploads it to Convex storage
- [x] Indexing action: hash check, Gemini Vision extraction to zod JSON, save to `pageExtractions`
- [x] RAG component indexing: namespace per project, key per page, `pageId` filter; delete chunks with the page
- [x] "View extracted text" per page, so users can check what the AI read
- [x] AI panel UI: chat, scope toggle (page / project), streamed answers with markdown + KaTeX
- [x] Retrieval with a similarity threshold and the "not in your notes" path
- [x] Strict grounding prompt with page citations; clickable source chips that jump to the page
- [x] Chat history saved per project with @convex-dev/agent
- [ ] Tune the threshold on 3–4 real handwritten pages (bands set from first measurements; see Answering)

**Exit (grounding gate):** answers cite the right pages, an off-topic question gets "not in your notes", and page vs project scope give visibly different answers.

### Phase 2.5 — PDF import and groups (core, added Oct 11)

Plan: `docs/migration-plan-pdf-groups.md`. Pages are a background layer (blank, ruled/grid/dotted, or a PDF page) plus an ink layer, in page-width units (width = 1000) with a physical size in PDF points.

**Part A: PDF import and annotation**
- [x] Schema: `sources`; page background/template/source/size/inkHash; extraction sourceText/annotationText/method
- [x] Migrate existing pages to page-width coordinates (idempotent, extraction hashes carried over, no re-OCR)
- [x] Import PDF (max 25 MB, 100 pages): stored once (reused by SHA-256), one page row per PDF page, insert after the current page
- [x] pdf.js background layer; all tools work on PDF pages; pixel-checked alignment at 50% and 150%
- [x] Text layer extracted locally (no AI call); scanned pages rendered and OCR'd once by vision; progress "Indexed n/N"
- [x] Highlights on PDF pages resolved to the underlying text-layer text (no AI call); handwriting OCR'd separately
- [x] sourceHash / inkHash: annotating never re-processes the PDF text; throttled workpool queue
- [x] Export: background + ink per page at 2.5 px/pt, each page keeps its size
- [x] Citations show the file name ("Page 7 · scanned-recovery.pdf"); "View extracted text" splits PDF text and annotations
- [ ] Optional: text-snap highlighter while drawing; pdf-lib export that keeps the original text selectable

**Part B: groups**
- [x] `groups`, `groupMembers`, `groupItems`, `groupCollections`, `reports`, `groupThreads`; snapshots are hidden read-only projects
- [x] `requireGroupRole(ctx, groupId, minRole)` in every group function (42/42 server-side permission checks pass)
- [x] Join modes (open / approval / invite), public/private, invite link and code
- [x] Submit notebook or single PDF as a snapshot (terms notice); owner/curator auto-approved; re-publish replaces the copy
- [x] Approve/reject, remove, pin, collections, reports; curator vs owner limits; ownership transfer before leaving
- [x] Fork: PDF files shared, ink private, extractions reused (embeddings only, no OCR)
- [x] Group library chat with page + item citations; members' forks and annotations never indexed
- [x] UI: groups list/discover, create dialog, group tabs (Library, Members, Pending, Settings), item viewer, join page, share dialog

**Part C: groups v2 (RBAC and collaboration)**
- [x] Joining follows visibility: public groups join instantly; private groups are listed but need an admin's approval (or the invite link). Making a group public admits everyone waiting
- [x] Roles owner > admin > curator > member, with one permission table (`convex/lib/groupRoles.ts`) used by every group function and by the UI
- [x] Members' material is reviewed; curators and above publish without review. Members can request the curator role; admins approve it
- [x] "Roles & access" screen for admins: join and curator requests, role dropdowns (owner appoints admins; admins manage curators and members), remove, transfer ownership, permission matrix, invite link
- [x] Add to library inside the group: upload a PDF, photos (combined into one PDF, OCR'd) or a text/Markdown file, or share from my notebooks
- [x] Uploaded pages are extracted once and indexed into the group's namespace only (not their own), so the group AI answers from them
- [x] Discussion tab: real-time messages that can link a library item; authors and curators can delete; recent-activity feed
- [x] Group quizzes: curators write a quiz from a library item; everyone takes it; leaderboard (best score per member); sources open the item viewer

### Phase 3 — Core AI features

- [x] Concept explanation: "Explain" mode in the AI panel, same grounded pipeline (retrieval, "not in your notes", citations)
- [x] Summary for a page and for the project (batched + merged for big notebooks), saved to `revisionSheets`, with "insert as new page"
- [x] Quiz builder UI: scope, count (5–20), types, difficulty; recent quizzes with scores
- [x] Quiz generation with structured output + zod; topic tag and source page per question; answers hidden until submitted
- [x] Quiz player: MCQ and true/false auto-graded, short answers graded by AI (one batched call) with feedback; "From Page N" links
- [x] Save attempts (score, per-topic) and update `topicStats` (level moves up above 80%, down below 50%, after 3+ answers)
- [x] Refine actions (simplify, grammar, structure, improve, exam-ready) on a selected text box or handwriting, creating `suggestions`
- [x] Suggestion card: original vs proposed, Accept / Reject / Edit then accept; handwriting accepted as a new typed block in free space; undoable (Ctrl+Z or toast)

Works on PDF pages too (notes come from the same extractions; handwriting selections on PDF pages OCR the pen ink).

### Phase 4 — Brownie-point features

- [ ] Flashcards: generate, flip UI with framer-motion, Know it / Still learning, simple spaced repetition
- [ ] Adaptive quiz: per-topic level from `topicStats`, next quiz weighted to weak topics
- [ ] Smart revision sheet for the project, with PDF export
- [ ] Selected-content assistance: lasso, then Explain / Summarise / Improve on only that part
- [ ] Progress page: per-topic accuracy, weak topics, recommended pages and a "quiz my weak topics" button

**Exit:** all five brownie points work end to end on the sample project.

### Phase 5 — Polish and deploy

- [ ] Loading, empty and error states everywhere; friendly message plus retry on 429
- [ ] Tablet layout: AI panel as a bottom sheet, touch and stylus tested
- [ ] Performance pass on a 2,000-stroke page
- [ ] Seed a demo project with prepared handwritten notes
- [ ] Deploy to Vercel + Convex production with production keys
- [ ] Run the full demo script twice on the deployed app

**Exit (demo-ready gate):** the full acceptance checklist passes on the deployed app.

### Phase 6 — Real-time collaboration

- [ ] `projectMembers` with owner / editor / viewer roles, invite by link, permission checks in every function
- [ ] Shared canvas sync (Yjs, or Convex reactive sync of strokes) so two users can draw at once
- [ ] Presence: live cursors with names and "who is on this page"

**Exit:** two browsers edit the same page at the same time without losing strokes.

### Phase 7 — LiveKit calling

- [ ] LiveKit Cloud project; token generation in a Convex action or Next.js route with livekit-server-sdk
- [ ] Call UI with @livekit/components-react: join/leave, mic, camera, screen share, participant grid
- [ ] One room per project, opened from the editor

**Exit:** two users in a project can talk, see each other and share a screen while editing.

## Non-functional requirements and risks

The biggest risk is the Gemini free-tier quota, so the whole pipeline is designed to make as few AI calls as possible.

**Non-functional requirements**

- **Performance:** drawing stays at 60 fps on a mid-range laptop. A page with 2,000 strokes still renders smoothly, using an offscreen cache of finished strokes and redrawing only the live stroke.
- **Saving:** no work lost on refresh. Autosave runs within about 1.5 s of the last change, with a clear save status.
- **AI latency:** chat starts streaming within about 3 s. Quiz and summary generation shows a loading state.
- **Security:** every Convex query and mutation checks that the signed-in user owns (or, later, is a member of) the project. API keys stay on the server, in the Convex env.
- **Responsive:** works on laptop and tablet (touch + stylus). The AI panel becomes a bottom sheet on narrow screens.
- **Accessibility:** keyboard shortcuts for tools and pages, and visible focus states on all controls.

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Gemini free-tier rate limits (429) | AI features fail mid-demo | Hash-check pages, debounce indexing, batch embeddings, cache outputs, Groq fallback for text, separate keys per teammate |
| Weak handwriting OCR on messy notes | Bad retrieval, wrong answers | White background, crop + downscale, prompt Gemini to also describe diagrams, show extracted text so users can check it |
| Convex 1 MB document limit | Large pages fail to save | Simplify stroke points; move big page JSON to file storage |
| RAG answers drift to general knowledge | Fails the PS grounding requirement | Similarity threshold before calling the LLM, strict grounding prompt, mandatory page citations |
| Mixing embedding models | Vector search silently breaks | Gemini Embedding only, fixed at 768 dimensions |
| Canvas engine takes longer than planned | Delays every later phase | Build the engine first; keep shapes and pixel eraser optional |
| Collaboration scope creep | Core features left unpolished | Collaboration and LiveKit start only after Phase 4 is done |
| Free-tier data used for training | Privacy concern | Demo with sample notes only |

## Success criteria and demo flow

The project is done when every PS requirement can be shown live in one continuous 5–7 minute demo, with grounding visibly working.

**Acceptance checklist**

- [ ] Create a project, add 3+ pages, rename, reorder and delete a page; reopen it and everything is intact
- [ ] Write, draw, erase, change colour and size, add and edit text, undo/redo, autosave
- [ ] Export the whole project to PDF with pages in the correct order
- [ ] Ask a question about handwritten notes and get an answer with page citations
- [ ] Ask about something not in the notes and get a clear "not in your notes" response
- [ ] Page-scope and project-scope answers visibly differ
- [ ] Generate a summary for a page and for the project
- [ ] Generate and take a quiz with MCQ, true/false and short-answer questions; short answers are graded
- [ ] Refine content; the original stays until Accept is clicked; Reject leaves it untouched
- [ ] Flashcards, adaptive quiz, revision sheet, selection assist and progress recommendations all work

**Demo script**

1. Sign in, create "DBMS Unit 3", and show three prepared pages of handwritten notes with a diagram.
2. Write a new line live and add a text box. Show autosave, reorder a page, export to PDF.
3. Open the AI panel. Ask about normalization and show the cited answer, then click the citation to jump to the page.
4. Ask about something not covered (e.g. "What is Kubernetes?") and show the "not in your notes" response.
5. Lasso a messy paragraph, click Simplify, show the suggestion card, then Accept.
6. Generate a mixed quiz, answer a few questions wrong, then show progress and recommended weak topics.
7. Flip through flashcards, then generate the smart revision sheet.
8. If built: open a second browser to show live collaboration, then start a LiveKit call with screen share.
