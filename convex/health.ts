import { action } from "./_generated/server";
import { v } from "convex/values";
import { generateText } from "ai";
import { withTextFallback } from "./ai/models";

// Phase 0 smoke test: `npx convex run health:hello`
export const hello = action({
  args: { prompt: v.optional(v.string()) },
  handler: async (_ctx, args) => {
    const { text } = await withTextFallback((model) =>
      generateText({
        model,
        prompt: args.prompt ?? "Say hello in five words.",
      }),
    );
    return text;
  },
});
