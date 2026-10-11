import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import type { LanguageModel } from "ai";
import { env } from "../_generated/server";

// Embedding output dimension. The RAG component's vector index uses this too;
// never mix in another embedding model or search silently breaks.
export const EMBEDDING_DIMENSIONS = 768;

function google() {
  if (!env.GOOGLE_GENERATIVE_AI_API_KEY) {
    throw new Error(
      "GOOGLE_GENERATIVE_AI_API_KEY is not set. Run: npx convex env set GOOGLE_GENERATIVE_AI_API_KEY <key>",
    );
  }
  return createGoogleGenerativeAI({ apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY });
}

// Multimodal: used for chat, generation and handwriting extraction.
export function gemini(): LanguageModel {
  return google()("gemini-2.5-flash");
}

export function geminiEmbedding() {
  return google().textEmbeddingModel("gemini-embedding-001");
}

export function embeddingProviderOptions() {
  return {
    google: { outputDimensionality: EMBEDDING_DIMENSIONS },
  };
}

function groqText(): LanguageModel | null {
  if (!env.GROQ_API_KEY) return null;
  return createGroq({ apiKey: env.GROQ_API_KEY })("llama-3.3-70b-versatile");
}

function isRateLimit(err: unknown) {
  const e = err as { statusCode?: number; message?: string } | undefined;
  if (e?.statusCode === 429) return true;
  const msg = e?.message ?? String(err);
  return (
    msg.includes("429") ||
    /rate.?limit|quota|resource.?exhausted/i.test(msg)
  );
}

// Text-only generation: Gemini first, Groq when Gemini is rate-limited.
// Never use this for vision or embeddings.
export async function withTextFallback<T>(
  run: (model: LanguageModel) => Promise<T>,
): Promise<T> {
  try {
    return await run(gemini());
  } catch (err) {
    const fallback = groqText();
    if (fallback && isRateLimit(err)) return await run(fallback);
    throw err;
  }
}
