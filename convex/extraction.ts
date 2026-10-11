import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { generateText, Output, embedMany } from "ai";
import { z } from "zod";
import {
  withVisionModel,
  geminiEmbedding,
  embeddingOptions,
  isRateLimit,
} from "./ai/models";
import { EXTRACTION_PROMPT, SCANNED_PAGE_PROMPT } from "./ai/prompts";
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

async function ocrImage(url: string, prompt: string, label: string) {
  const res = await fetch(url);
  const mediaType = res.headers.get("content-type") ?? "image/png";
  const image = new Uint8Array(await res.arrayBuffer());
  const started = Date.now();
  const result = await withVisionModel(async ({ model, providerOptions, label }) => {
    const r = await generateText({
      model,
      output: Output.object({ schema: extractionSchema }),
      providerOptions,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "file", data: image, mediaType },
          ],
        },
      ],
    });
    return { output: r.output, model: label };
  });
  console.log(`ocr ${label} via ${result.model} took ${Date.now() - started}ms`);
  return result.output;
}

// Pipeline per page:
//  - PDF text: reused while sourceHash is unchanged (text layer at import =
//    no AI call; scanned pages are OCR'd once)
//  - ink: OCR'd only when inkHash changed; PDF highlights come from the text layer
//  - chunk -> embed (one batch call) -> replace the page's entry in the namespace
export const indexPage = internalAction({
  args: { pageId: v.id("pages") },
  handler: async (ctx, { pageId }) => {
    const state = await ctx.runQuery(internal.indexing.getState, { pageId });
    if (!state) return null;
    const prev = state.extraction;

    try {
      // 1. The PDF page's own text.
      let sourceText: string | undefined;
      let method: "textlayer" | "vision" | undefined;
      let topics: string[] = prev?.topics ?? [];
      if (state.background === "pdf" && state.sourceHash) {
        if (prev?.sourceHash === state.sourceHash && prev.sourceText !== null) {
          sourceText = prev.sourceText;
          method = prev.method ?? "textlayer";
        } else if (state.sourceImageUrl) {
          const out = await ocrImage(state.sourceImageUrl, SCANNED_PAGE_PROMPT, `${pageId} source`);
          sourceText = formatOcr(out);
          method = "vision";
          topics = out.topics.slice(0, 5);
        } else {
          throw new Error("This PDF page's text isn't available yet.");
        }
      }

      // 2. Handwriting on top, reusing the previous OCR while the ink is unchanged.
      let ocrText = "";
      let ocrInkHash = "";
      if (state.inkHash) {
        if (prev?.inkHash === state.inkHash) {
          ocrText = prev.ocrText;
          ocrInkHash = state.inkHash;
        } else {
          if (!state.imageUrl || !state.imageInkHash) {
            throw new Error("The page's handwriting image hasn't been uploaded yet.");
          }
          const out = await ocrImage(state.imageUrl, EXTRACTION_PROMPT, `${pageId} ink`);
          ocrText = formatOcr(out);
          ocrInkHash = state.imageInkHash;
          if (state.background !== "pdf" || topics.length === 0) {
            topics = out.topics.slice(0, 5);
          }
        }
      }

      // 3. What the AI reads.
      const highlight = state.background === "pdf" ? state.highlightText.trim() : "";
      const annotationText = [
        state.typedText.trim() && `Typed notes:\n${state.typedText.trim()}`,
        ocrText && `Handwritten notes:\n${ocrText}`,
        highlight && `Highlighted passages:\n${highlight}`,
      ]
        .filter(Boolean)
        .join("\n\n");
      const sourceLabel = state.sourceName
        ? `${state.sourceName}, PDF page ${state.sourcePageIndex + 1}`
        : "PDF page";
      const text = [
        sourceText?.trim() && `Page content (${sourceLabel}):\n${sourceText.trim()}`,
        annotationText && `Student's annotations:\n${annotationText}`,
      ]
        .filter(Boolean)
        .join("\n\n");

      // 4. Replace this page's chunks in the project's namespace.
      if (state.isSnapshot) {
        // group copies are embedded into the group's namespace instead
      } else if (text) {
        const header = [
          state.title,
          state.sourceName && `(${state.sourceName})`,
          topics.length && `topics: ${topics.join(", ")}`,
        ]
          .filter(Boolean)
          .join(" ");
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

      // If the ink changed after its image was rendered, the result is
      // recorded but left stale so the next request re-runs OCR.
      const upToDate = ocrInkHash === state.inkHash;
      await ctx.runMutation(internal.indexing.finish, {
        pageId,
        text,
        sourceText,
        method,
        sourceHash: state.sourceHash ?? undefined,
        annotationText,
        ocrText,
        topics,
        contentHash: upToDate ? state.contentHash : "stale",
        inkHash: ocrInkHash,
      });
    } catch (err) {
      console.error("indexPage failed", err);
      if (isRateLimit(err)) {
        await ctx.runMutation(internal.indexing.fail, {
          pageId,
          error: "AI rate limit reached; retrying shortly.",
          retrying: true,
        });
        throw err; // let the workpool retry with backoff
      }
      await ctx.runMutation(internal.indexing.fail, {
        pageId,
        error: err instanceof Error ? err.message.slice(0, 300) : "Indexing failed",
      });
    }
    return null;
  },
});
