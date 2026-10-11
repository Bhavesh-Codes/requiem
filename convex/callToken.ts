"use node";

import { action, env } from "./_generated/server";
import { internal } from "./_generated/api";
import { v, ConvexError } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { AccessToken } from "livekit-server-sdk";

// One LiveKit room per group. The room is created by LiveKit on first join
// and only people holding a token from joinToken can enter it.
// Mints a short-lived LiveKit token for a member of the group. The caller's
// identity comes from the session, never from an argument.
export const joinToken = action({
  args: { groupId: v.id("groups") },
  handler: async (ctx, args): Promise<{ token: string; room: string }> => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new ConvexError("Not signed in");
    const member = await ctx.runQuery(internal.callAccess.check, {
      groupId: args.groupId,
      userId,
    });
    if (!member) throw new ConvexError("Only group members can join the call");

    const apiKey = env.LIVEKIT_API_KEY;
    const apiSecret = env.LIVEKIT_API_SECRET;
    if (!apiKey || !apiSecret) throw new ConvexError("Video calls aren't configured yet");

    const room = `group-${args.groupId}`;
    const token = new AccessToken(apiKey, apiSecret, {
      identity: userId,
      name: member.name,
      ttl: "4h",
      metadata: JSON.stringify({ role: member.role }),
    });
    token.addGrant({
      room,
      roomJoin: true,
      canPublish: true,
      canPublishData: true,
      canSubscribe: true,
    });
    return { token: await token.toJwt(), room };
  },
});
