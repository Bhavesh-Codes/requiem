import { RAG } from "@convex-dev/rag";
import { components } from "./_generated/api";
import { MutationCtx } from "./_generated/server";
import { Id } from "./_generated/dataModel";
import { geminiEmbedding, EMBEDDING_DIMENSIONS } from "./ai/models";

// itemId is set for entries in a group library namespace
export type PageEntryMetadata = { pageId: string; itemId?: string };

// One namespace per project, one entry per page (key = pageId).
// Chunks are embedded by us (RETRIEVAL_DOCUMENT) and queries too (RETRIEVAL_QUERY);
// the model here is what the component records for the namespace.
export const rag = new RAG<Record<string, never>, PageEntryMetadata>(
  components.rag,
  {
    textEmbeddingModel: geminiEmbedding(),
    embeddingDimension: EMBEDDING_DIMENSIONS,
  },
);

// Cosine-score bands for project-scope retrieval with gemini-embedding-2.
// Measured on real notes (chunks carry a title header and long text): an
// unrelated question tops out around 0.55-0.58, a clearly related one lands
// anywhere from 0.61 to 0.80. The bands overlap, so a score can't separate
// "about my notes" from "not about my notes" on its own.
// Below LOW: answer "not in your notes" with no LLM call (nothing similar).
// LOW..HIGH: let the LLM decide whether the chunks actually answer it.
export const SCORE_LOW = 0.5;
export const SCORE_HIGH = 0.72;
export const TOP_K = 8;

export async function deletePageFromIndex(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  pageId: Id<"pages">,
) {
  const namespace = await rag.getNamespace(ctx, { namespace: projectId });
  if (!namespace) return;
  await rag.deleteByKeyAsync(ctx, {
    namespaceId: namespace.namespaceId,
    key: pageId,
  });
}

// Split extracted page text into ~900-char chunks on paragraph boundaries.
export function chunkPageText(text: string, maxChars = 900): string[] {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const p of paragraphs) {
    if (current && current.length + p.length + 2 > maxChars) {
      chunks.push(current);
      current = "";
    }
    if (p.length > maxChars) {
      for (let i = 0; i < p.length; i += maxChars) {
        chunks.push(p.slice(i, i + maxChars));
      }
    } else {
      current = current ? `${current}\n\n${p}` : p;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
