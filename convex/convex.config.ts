import { defineApp } from "convex/server";
import { v } from "convex/values";
import rag from "@convex-dev/rag/convex.config";
import agent from "@convex-dev/agent/convex.config";

const app = defineApp({
  env: {
    GOOGLE_GENERATIVE_AI_API_KEY: v.optional(v.string()),
    GROQ_API_KEY: v.optional(v.string()),
  },
});
app.use(rag);
app.use(agent);
export default app;
