import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { env } from "../_generated/server";

// LLM calls go to Groq; Gemini is used for embeddings (and only as a last
// resort for generation when every Groq model is rate-limited). To add
// another provider (e.g. OpenRouter), append a candidate to the chains below.

// Embedding output dimension. The RAG component's vector index uses this too;
// never mix in another embedding model or search silently breaks.
export const EMBEDDING_DIMENSIONS = 768;

// Providers read keys lazily, so these are safe at module scope even on a
// deployment where a key isn't set yet.
function google() {
  return createGoogleGenerativeAI({ apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY });
}
function groq() {
  return createGroq({ apiKey: env.GROQ_API_KEY });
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

const groqGptOss = () => groq()("openai/gpt-oss-120b");
const groqQwen = () => groq()("qwen/qwen3.8-27b");
const geminiFlash = () => google()("gemini-3.8-flash");

type LanguageModel =
  | ReturnType<typeof groqGptOss>
  | ReturnType<typeof geminiFlash>;
type ProviderOptions = Record<string, Record<string, string | Record<string, string>>>;

type Candidate = {
  label: string;
  available: () => boolean;
  model: () => LanguageModel;
  // keep latency (and quota) down; none of our tasks need deep reasoning
  providerOptions: ProviderOptions;
};

const GROQ_GPT_OSS: Candidate = {
  label: "groq/gpt-oss-120b",
  available: () => !!env.GROQ_API_KEY,
  model: groqGptOss,
  providerOptions: { groq: { reasoningEffort: "low" } },
};
const GROQ_QWEN: Candidate = {
  label: "groq/qwen3.8-27b",
  available: () => !!env.GROQ_API_KEY,
  model: groqQwen,
  providerOptions: {},
};
const GEMINI_FLASH: Candidate = {
  label: "gemini-3.8-flash",
  available: () => !!env.GOOGLE_GENERATIVE_AI_API_KEY,
  model: geminiFlash,
  providerOptions: { google: { thinkingConfig: { thinkingLevel: "low" } } },
};

// Text generation (chat, summaries, quizzes): strongest first.
const TEXT_CHAIN = [GROQ_GPT_OSS, GROQ_QWEN, GEMINI_FLASH];
// Image understanding (handwriting / scanned-page OCR): gpt-oss has no vision.
const VISION_CHAIN = [GROQ_QWEN, GEMINI_FLASH];

export type ModelChoice = {
  label: string;
  model: LanguageModel;
  providerOptions: ProviderOptions;
};

export function isRateLimit(err: unknown) {
  const e = err as { statusCode?: number; message?: string } | undefined;
  if (e?.statusCode === 429) return true;
  const msg = e?.message ?? String(err);
  return (
    msg.includes("429") ||
    /rate.?limit|quota|resource.?exhausted|too many requests/i.test(msg)
  );
}

// Try each available model in order, moving on only when one is rate-limited.
async function withChain<T>(
  chain: Candidate[],
  run: (choice: ModelChoice) => Promise<T>,
): Promise<T> {
  const candidates = chain.filter((c) => c.available());
  if (candidates.length === 0) throw new Error("No LLM API key is configured.");
  let lastErr: unknown;
  for (const c of candidates) {
    try {
      return await run({
        label: c.label,
        model: c.model(),
        providerOptions: c.providerOptions,
      });
    } catch (err) {
      lastErr = err;
      if (!isRateLimit(err)) throw err;
      console.warn(`${c.label} rate-limited, trying the next model`);
    }
  }
  throw lastErr;
}

export function withTextModel<T>(run: (choice: ModelChoice) => Promise<T>) {
  return withChain(TEXT_CHAIN, run);
}

export function withVisionModel<T>(run: (choice: ModelChoice) => Promise<T>) {
  return withChain(VISION_CHAIN, run);
}

// The chat agent's configured model; each call overrides it via the chain.
export function primaryTextModel() {
  return groqGptOss();
}
