import { action, internalAction } from "./_generated/server";
import { v } from "convex/values";
import { generateText, embed, cosineSimilarity } from "ai";
import {
  withTextModel,
  geminiEmbedding,
  embeddingOptions,
} from "./ai/models";
import { env } from "./_generated/server";

// Phase 0 smoke test: `npx convex run health:hello`
export const hello = action({
  args: { prompt: v.optional(v.string()) },
  handler: async (_ctx, args) => {
    return await withTextModel(async ({ model, providerOptions, label }) => {
      const { text } = await generateText({
        model,
        providerOptions,
        prompt: args.prompt ?? "Say hello in five words.",
      });
      return `${label}: ${text}`;
    });
  },
});

// `npx convex run health:embedTest`
export const embedTest = internalAction({
  args: {},
  handler: async () => {
    const model = geminiEmbedding();
    const doc = await embed({
      model,
      value: "B-tree: balanced search tree, each node has up to m children",
      providerOptions: embeddingOptions("RETRIEVAL_DOCUMENT"),
    });
    const q = await embed({
      model,
      value: "Explain B-Trees",
      providerOptions: embeddingOptions("RETRIEVAL_QUERY"),
    });
    const off = await embed({
      model,
      value: "What is Kubernetes?",
      providerOptions: embeddingOptions("RETRIEVAL_QUERY"),
    });
    return {
      dims: doc.embedding.length,
      related: cosineSimilarity(doc.embedding, q.embedding),
      unrelated: cosineSimilarity(doc.embedding, off.embedding),
    };
  },
});

// Which Groq models this key can use: `npx convex run health:listGroqModels`
export const listGroqModels = internalAction({
  args: {},
  handler: async () => {
    const res = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${env.GROQ_API_KEY}` },
    });
    const body = (await res.json()) as {
      data?: { id: string; context_window?: number; active?: boolean }[];
    };
    return (body.data ?? [])
      .filter((m) => m.active !== false)
      .map((m) => `${m.id} (${m.context_window ?? "?"} ctx)`)
      .sort();
  },
});

// Which Gemini models this key can use: `npx convex run health:listModels`
export const listModels = internalAction({
  args: { filter: v.optional(v.string()) },
  handler: async (_ctx, args) => {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000&key=${env.GOOGLE_GENERATIVE_AI_API_KEY}`,
    );
    const body = (await res.json()) as {
      models?: { name: string; supportedGenerationMethods: string[] }[];
    };
    return (body.models ?? [])
      .filter((m) => !args.filter || m.name.includes(args.filter))
      .map((m) => `${m.name} [${m.supportedGenerationMethods.join(",")}]`);
  },
});
