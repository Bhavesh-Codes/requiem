import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { generateText, Output, embedMany } from "ai";
import { z } from "zod";
import {
  gemini,
  geminiEmbedding,
  embeddingOptions,
  isRateLimit,
} from "./ai/models";
import { EXTRACTION_PROMPT } from "./ai/prompts";
import { rag, chunkPageText } from "./rag";

const extractionSchema = z.object({
  text: z.string(),
  diagrams: z.array(z.string()),
  formulas: z.array(z.string()),
  topics: z.array(z.string()),
});

function formatOcr(out: z.infer<typeof extractionSchema>) {
  const parts = [out.text.trim()];
  if (out.diagrams.length) {
    parts.push("Diagrams:\n" + out.diagrams.map((d) => `- [Diagram] ${d}`).join("\n"));
  }
  if (out.formulas.length) {
    parts.push("Formulas:\n" + out.formulas.map((f) => `- $${f}$`).join("\n"));
  }
  return parts.filter(Boolean).join("\n\n");
}

// Pipeline: hash check -> (Vision OCR only if handwriting changed) -> chunk ->
// embed (one batch call) -> replace the page's entry in the project namespace.
export const indexPage = internalAction({
  args: { pageId: v.id("pages") },
  handler: async (ctx, { pageId }) => {
    const state = await ctx.runQuery(internal.indexing.getState, { pageId });
    if (!state) return null;

    try {
      // 1. Handwriting OCR, reusing the previous result when strokes are unchanged.
      let ocrText = "";
      let topics: string[] = [];
      let ocrStrokesHash = "";
      if (state.strokesHash) {
        if (state.extraction?.strokesHash === state.strokesHash) {
          ocrText = state.extraction.ocrText;
          topics = state.extraction.ocrTopics;
          ocrStrokesHash = state.strokesHash;
        } else {
          if (!state.imageUrl || !state.imageStrokesHash) {
            throw new Error("The page image hasn't been uploaded yet.");
          }
          const image = new Uint8Array(
            await (await fetch(state.imageUrl)).arrayBuffer(),
          );
          const started = Date.now();
          const { output } = await generateText({
            model: gemini(),
            output: Output.object({ schema: extractionSchema }),
            // transcription needs little reasoning; keeps latency and quota down
            providerOptions: {
              google: { thinkingConfig: { thinkingLevel: "minimal" } },
            },
            messages: [
              {
                role: "user",
                content: [
                  { type: "text", text: EXTRACTION_PROMPT },
                  { type: "file", data: image, mediaType: "image/png" },
                ],
              },
            ],
          });
          console.log(`ocr ${pageId} took ${Date.now() - started}ms`);
          ocrText = formatOcr(output);
          topics = output.topics.slice(0, 5);
          ocrStrokesHash = state.imageStrokesHash;
        }
      }

      // 2. What the AI reads: typed text boxes directly, plus OCR.
      const text = [
        state.typedText.trim() && `Typed notes:\n${state.typedText.trim()}`,
        ocrText && `Handwritten notes:\n${ocrText}`,
      ]
        .filter(Boolean)
        .join("\n\n");

      // 3. Replace this page's chunks in the project's namespace.
      if (text) {
        const header = `${state.title}${topics.length ? ` (topics: ${topics.join(", ")})` : ""}`;
        const chunks = chunkPageText(text).map((c) => `${header}\n${c}`);
        const { embeddings } = await embedMany({
          model: geminiEmbedding(),
          values: chunks,
          providerOptions: embeddingOptions("RETRIEVAL_DOCUMENT"),
        });
        await rag.add(ctx, {
          namespace: state.projectId,
          key: pageId,
          title: state.title,
          metadata: { pageId },
          chunks: chunks.map((c, i) => ({ text: c, embedding: embeddings[i] })),
        });
      } else {
        const namespace = await rag.getNamespace(ctx, {
          namespace: state.projectId,
        });
        if (namespace) {
          await rag.deleteByKey(ctx, {
            namespaceId: namespace.namespaceId,
            key: pageId,
          });
        }
      }

      // If the handwriting changed after the image was rendered, the result
      // is recorded but left stale so the next request re-runs OCR.
      const upToDate = ocrStrokesHash === state.strokesHash;
      await ctx.runMutation(internal.indexing.finish, {
        pageId,
        text,
        ocrText,
        topics,
        contentHash: upToDate ? state.contentHash : "stale",
        strokesHash: ocrStrokesHash,
      });
    } catch (err) {
      console.error("indexPage failed", err);
      await ctx.runMutation(internal.indexing.fail, {
        pageId,
        error: isRateLimit(err)
          ? "AI rate limit reached. Try again in a minute."
          : err instanceof Error
            ? err.message.slice(0, 300)
            : "Indexing failed",
      });
    }
    return null;
  },
});
