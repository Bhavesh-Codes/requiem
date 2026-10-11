"use client";

import { Track } from "livekit-client";
import { useParticipants, useTrackToggle } from "@livekit/components-react";
import { toast } from "sonner";
import { Mic, MicOff, MessageSquare, MonitorUp, MonitorOff, PhoneOff, Users, Video, VideoOff } from "lucide-react";
import { cx } from "@/components/ui/kit";

const round =
  "relative grid size-11 shrink-0 place-items-center rounded-full border-2 border-black transition-[transform,background-color] duration-150 active:scale-95 disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

function Toggle({
  source,
  on,
  off,
  onLabel,
  offLabel,
  disabled,
}: {
  source: Track.Source.Microphone | Track.Source.Camera | Track.Source.ScreenShare;
  on: React.ReactNode;
  off: React.ReactNode;
  onLabel: string;
  offLabel: string;
  disabled?: boolean;
}) {
  const { toggle, enabled, pending } = useTrackToggle({
    source,
    onDeviceError: () => toast.error("Couldn't access that device. Check your browser permissions."),
  });
  return (
    <button
      type="button"
      onClick={() => void toggle()}
      disabled={pending || disabled}
      aria-pressed={enabled}
      title={enabled ? onLabel : offLabel}
      aria-label={enabled ? onLabel : offLabel}
      className={cx(round, enabled ? "bg-white hover:bg-brand-pale-yellow" : "bg-red-600 text-white hover:bg-red-700")}
    >
      {enabled ? on : off}
    </button>
  );
}

export function CallControls({
  chatOpen,
  unread,
  onToggleChat,
  onLeave,
}: {
  chatOpen: boolean;
  unread: number;
  onToggleChat: () => void;
  onLeave: () => void;
}) {
  const participants = useParticipants();
  const canShare = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;
  const share = useTrackToggle({
    source: Track.Source.ScreenShare,
    onDeviceError: () => toast.error("Screen sharing was blocked or cancelled."),
  });

  return (
    <div className="mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-2 rounded-full border-2 border-black bg-white px-3 py-2 shadow-pop-black">
      <span className="flex items-center gap-1 px-2 text-xs font-bold text-black/65" title="People in the call">
        <Users size={14} /> {participants.length}
      </span>
      <Toggle source={Track.Source.Microphone} on={<Mic size={18} />} off={<MicOff size={18} />} onLabel="Mute microphone" offLabel="Unmute microphone" />
      <Toggle source={Track.Source.Camera} on={<Video size={18} />} off={<VideoOff size={18} />} onLabel="Turn camera off" offLabel="Turn camera on" />
      <button
        type="button"
        onClick={() => void share.toggle()}
        disabled={!canShare || share.pending}
        aria-pressed={share.enabled}
        title={canShare ? (share.enabled ? "Stop sharing" : "Share your screen") : "Screen sharing isn't supported on this device"}
        aria-label={share.enabled ? "Stop sharing your screen" : "Share your screen"}
        className={cx(round, share.enabled ? "bg-brand-magenta text-white hover:brightness-110" : "bg-white hover:bg-brand-pale-yellow")}
      >
        {share.enabled ? <MonitorOff size={18} /> : <MonitorUp size={18} />}
      </button>
      <button
        type="button"
        onClick={onToggleChat}
        aria-pressed={chatOpen}
        title="Chat"
        aria-label="Toggle chat"
        className={cx(round, chatOpen ? "bg-black text-white hover:bg-brand-violet" : "bg-white hover:bg-brand-pale-yellow")}
      >
        <MessageSquare size={18} />
        {unread > 0 && !chatOpen && (
          <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full border-2 border-black bg-brand-magenta px-1 text-[10px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={onLeave}
        title="Leave call"
        aria-label="Leave call"
        className={cx(round, "w-14 bg-red-600 text-white hover:bg-red-700")}
      >
        <PhoneOff size={18} />
      </button>
    </div>
  );
}
