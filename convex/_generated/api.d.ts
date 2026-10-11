/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as ai_models from "../ai/models.js";
import type * as ai_prompts from "../ai/prompts.js";
import type * as auth from "../auth.js";
import type * as callAccess from "../callAccess.js";
import type * as callToken from "../callToken.js";
import type * as chat from "../chat.js";
import type * as extraction from "../extraction.js";
import type * as generate from "../generate.js";
import type * as groupChat from "../groupChat.js";
import type * as groupFeed from "../groupFeed.js";
import type * as groupIndex from "../groupIndex.js";
import type * as groupItems from "../groupItems.js";
import type * as groups from "../groups.js";
import type * as health from "../health.js";
import type * as helpers from "../helpers.js";
import type * as http from "../http.js";
import type * as indexing from "../indexing.js";
import type * as lib_groupRoles from "../lib/groupRoles.js";
import type * as lib_notes from "../lib/notes.js";
import type * as lib_pageData from "../lib/pageData.js";
import type * as lib_snapshot from "../lib/snapshot.js";
import type * as migrations from "../migrations.js";
import type * as pages from "../pages.js";
import type * as projects from "../projects.js";
import type * as quizzes from "../quizzes.js";
import type * as rag from "../rag.js";
import type * as refine from "../refine.js";
import type * as sources from "../sources.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "ai/models": typeof ai_models;
  "ai/prompts": typeof ai_prompts;
  auth: typeof auth;
  callAccess: typeof callAccess;
  callToken: typeof callToken;
  chat: typeof chat;
  extraction: typeof extraction;
  generate: typeof generate;
  groupChat: typeof groupChat;
  groupFeed: typeof groupFeed;
  groupIndex: typeof groupIndex;
  groupItems: typeof groupItems;
  groups: typeof groups;
  health: typeof health;
  helpers: typeof helpers;
  http: typeof http;
  indexing: typeof indexing;
  "lib/groupRoles": typeof lib_groupRoles;
  "lib/notes": typeof lib_notes;
  "lib/pageData": typeof lib_pageData;
  "lib/snapshot": typeof lib_snapshot;
  migrations: typeof migrations;
  pages: typeof pages;
  projects: typeof projects;
  quizzes: typeof quizzes;
  rag: typeof rag;
  refine: typeof refine;
  sources: typeof sources;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rag: import("@convex-dev/rag/_generated/component.js").ComponentApi<"rag">;
  agent: import("@convex-dev/agent/_generated/component.js").ComponentApi<"agent">;
  indexPool: import("@convex-dev/workpool/_generated/component.js").ComponentApi<"indexPool">;
};
