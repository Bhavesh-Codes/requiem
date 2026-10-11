import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { env } from "../_generated/server";

// Embedding output dimension. The RAG component's vector index uses this too;
// never mix in another embedding model or search silently breaks.
export const EMBEDDING_DIMENSIONS = 768;

// The provider reads the key lazily, so this is safe at module scope
// even on a deployment where the key isn't set yet.
function google() {
  return createGoogleGenerativeAI({ apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY });
}

// Multimodal: used for chat, generation and handwriting extraction.
export function gemini() {
  return google()("gemini-3.8-flash");
}

export function geminiEmbedding() {
  return google().textEmbeddingModel("gemini-embedding-2");
}

// Notes and questions are embedded asymmetrically; this matters for
// matching conversational questions against terse handwritten notes.
export function embeddingOptions(
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY",
) {
  return {
    google: { outputDimensionality: EMBEDDING_DIMENSIONS, taskType },
  };
}

export function groqModel() {
  if (!env.GROQ_API_KEY) return null;
  return createGroq({ apiKey: env.GROQ_API_KEY })("llama-3.3-70b-versatile");
}

export type Model =
  | ReturnType<typeof gemini>
  | NonNullable<ReturnType<typeof groqModel>>;

export function isRateLimit(err: unknown) {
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
  run: (model: Model) => Promise<T>,
): Promise<T> {
  try {
    return await run(gemini());
  } catch (err) {
    const fallback = groqModel();
    if (fallback && isRateLimit(err)) return await run(fallback);
    throw err;
  }
}
