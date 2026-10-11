"use client";

import { useEffect, useState } from "react";
import { useAction } from "convex/react";
import { LiveKitRoom, RoomAudioRenderer, useChat } from "@livekit/components-react";
import "@livekit/components-styles";
import { toast } from "sonner";
import { Mic, MicOff, Video, VideoOff, ShieldCheck, Loader2, Radio } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Button, Chip, cx } from "@/components/ui/kit";
import { CallStage } from "./CallStage";
import { CallControls } from "./CallControls";
import { CallChat } from "./CallChat";

const LIVEKIT_URL = process.env.NEXT_PUBLIC_LIVEKIT_URL;

function errText(err: unknown) {
  if (err && typeof err === "object" && "data" in err && typeof err.data === "string") return err.data;
  return err instanceof Error ? err.message.replace(/^.*ConvexError: /, "").split("\n")[0] : "Something went wrong";
}

function DeviceChoice({
  on,
  onClick,
  onIcon,
  offIcon,
  label,
}: {
  on: boolean;
  onClick: () => void;
  onIcon: React.ReactNode;
  offIcon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cx(
        "flex h-10 items-center gap-2 rounded-full border-2 border-black px-4 text-sm font-semibold transition-colors",
        on ? "bg-brand-pale-green hover:bg-white" : "bg-white text-black/60 hover:bg-brand-pale-yellow",
      )}
    >
      {on ? onIcon : offIcon} {label}
    </button>
  );
}

// Inside the room: the stage, the chat panel and the control bar.
function InCall({ onLeave }: { onLeave: () => void }) {
  const [chatOpen, setChatOpen] = useState(false);
  const { chatMessages, send, isSending } = useChat();
  // how many messages were already there when the panel was last closed
  const [seenCount, setSeenCount] = useState(0);
  const unread = chatOpen ? 0 : chatMessages.slice(seenCount).filter((m) => !m.from?.isLocal).length;

  return (
    <div className="flex h-[calc(100dvh-14rem)] min-h-[28rem] flex-col gap-3">
      <div className={cx("grid min-h-0 flex-1 gap-3", chatOpen && "lg:grid-cols-[1fr_340px]")}>
        <div className="min-h-0 rounded-3xl border-2 border-black bg-brand-violet p-3">
          <CallStage />
        </div>
        {chatOpen && (
          <CallChat
            chatMessages={chatMessages}
            send={send}
            isSending={isSending}
            onClose={() => {
              setSeenCount(chatMessages.length);
              setChatOpen(false);
            }}
          />
        )}
      </div>
      <CallControls
        chatOpen={chatOpen}
        unread={unread}
        onToggleChat={() => {
          if (chatOpen) setSeenCount(chatMessages.length);
          setChatOpen(!chatOpen);
        }}
        onLeave={onLeave}
      />
    </div>
  );
}

// Group video call: members only. The token is minted server-side
// (convex/callToken.ts), which refuses anyone who isn't an active member.
// Self-contained: the group page only needs to render <GroupCall />.
export function GroupCall({
  groupId,
  groupName,
  onActiveChange,
}: {
  groupId: Id<"groups">;
  groupName: string;
  onActiveChange?: (active: boolean) => void;
}) {
  const getToken = useAction(api.callToken.joinToken);
  const [token, setToken] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(false);

  useEffect(() => {
    onActiveChange?.(token !== null);
  }, [token, onActiveChange]);

  async function join() {
    setJoining(true);
    try {
      const res = await getToken({ groupId });
      setToken(res.token);
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setJoining(false);
    }
  }

  if (!LIVEKIT_URL) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border-2 border-black bg-white p-6 shadow-pop sm:p-8">
        <div className="flex items-center gap-2">
          <Radio size={18} />
          <Chip tone="pink">Live Study Call</Chip>
        </div>
        <h2 className="mt-3 font-display text-3xl leading-tight tracking-tight">Call {groupName}</h2>
        <p className="mt-2 text-sm font-medium text-black/65">
          Talk, share your camera or screen and chat live with members of {groupName}.
        </p>
        <div className="mt-5 rounded-2xl border-2 border-dashed border-black/30 bg-brand-pale-yellow p-4 text-xs font-semibold text-black/80">
          To connect live audio &amp; video, set <code>NEXT_PUBLIC_LIVEKIT_URL</code> in environment variables.
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <DeviceChoice on={mic} onClick={() => setMic((m) => !m)} onIcon={<Mic size={16} />} offIcon={<MicOff size={16} />} label={mic ? "Mic on" : "Mic off"} />
          <DeviceChoice on={cam} onClick={() => setCam((c) => !c)} onIcon={<Video size={16} />} offIcon={<VideoOff size={16} />} label={cam ? "Camera on" : "Camera off"} />
        </div>
        <Button variant="accent" size="lg" className="mt-6 w-full" disabled>
          Configure LiveKit to start
        </Button>
      </div>
    );
  }

  if (token) {
    return (
      <LiveKitRoom
        serverUrl={LIVEKIT_URL}
        token={token}
        connect
        audio={mic}
        video={cam}
        onDisconnected={() => setToken(null)}
        onError={(err) => toast.error(err.message)}
        onMediaDeviceFailure={() => toast.error("Couldn't access your camera or microphone. Check your browser permissions.")}
      >
        <RoomAudioRenderer />
        <InCall onLeave={() => setToken(null)} />
      </LiveKitRoom>
    );
  }

  return (
    <div className="mx-auto max-w-xl rounded-3xl border-2 border-black bg-white p-6 shadow-pop sm:p-8">
      <div className="flex items-center gap-2">
        <Radio size={18} />
        <Chip tone="pink">Members only</Chip>
      </div>
      <h2 className="mt-3 font-display text-3xl leading-tight tracking-tight">Call {groupName}</h2>
      <p className="mt-2 text-sm font-medium text-black/65">
        Talk, share your camera or screen and chat with other members of this group. Nobody outside the group can join.
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <DeviceChoice on={mic} onClick={() => setMic((m) => !m)} onIcon={<Mic size={16} />} offIcon={<MicOff size={16} />} label={mic ? "Mic on" : "Mic off"} />
        <DeviceChoice on={cam} onClick={() => setCam((c) => !c)} onIcon={<Video size={16} />} offIcon={<VideoOff size={16} />} label={cam ? "Camera on" : "Camera off"} />
      </div>
      <Button variant="accent" size="lg" className="mt-6 w-full" disabled={joining} onClick={() => void join()}>
        {joining ? <Loader2 size={16} className="animate-spin" /> : null} Join call
      </Button>
      <p className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-black/55">
        <ShieldCheck size={14} /> You can change mic, camera and screen sharing once you&apos;re in.
      </p>
    </div>
  );
}
