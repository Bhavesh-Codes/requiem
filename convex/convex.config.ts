import { defineApp } from "convex/server";
import { v } from "convex/values";
import rag from "@convex-dev/rag/convex.config";
import agent from "@convex-dev/agent/convex.config";
import workpool from "@convex-dev/workpool/convex.config";

const app = defineApp({
  env: {
    GOOGLE_GENERATIVE_AI_API_KEY: v.optional(v.string()),
    GROQ_API_KEY: v.optional(v.string()),
    // group video calls (LiveKit); the token is minted in convex/callToken.ts
    LIVEKIT_API_KEY: v.optional(v.string()),
    LIVEKIT_API_SECRET: v.optional(v.string()),
  },
});
app.use(rag);
app.use(agent);
// throttled queue for page indexing (OCR + embeddings)
app.use(workpool, { name: "indexPool" });
export default app;
