"use client";

import { Track } from "livekit-client";
import {
  VideoTrack,
  isTrackReference,
  useIsMuted,
  useIsSpeaking,
  useTracks,
  type TrackReferenceOrPlaceholder,
} from "@livekit/components-react";
import { MicOff, MonitorUp } from "lucide-react";
import { cx } from "@/components/ui/kit";

// Avatar tints, picked from the participant identity so a person keeps a colour.
const TINTS = ["#c2b4eb", "#a4f6f8", "#faed8f", "#feb6fa", "#fbbe63", "#b8f5b1"];
function tintFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

function Tile({ trackRef, className }: { trackRef: TrackReferenceOrPlaceholder; className?: string }) {
  const { participant, source } = trackRef;
  const speaking = useIsSpeaking(participant);
  const micMuted = useIsMuted({ participant, source: Track.Source.Microphone });
  const isScreen = source === Track.Source.ScreenShare;
  const hasVideo = isTrackReference(trackRef) && !trackRef.publication.isMuted;
  const name = participant.name || participant.identity;

  return (
    <div
      className={cx(
        "relative overflow-hidden rounded-2xl border-2 bg-black transition-shadow duration-150",
        speaking && !isScreen ? "border-brand-magenta shadow-[0_0_0_3px_var(--color-brand-magenta)]" : "border-black",
        className,
      )}
    >
      {hasVideo ? (
        <VideoTrack
          trackRef={trackRef}
          className={cx(
            "absolute inset-0 h-full w-full",
            isScreen ? "object-contain" : "object-cover",
            participant.isLocal && !isScreen && "-scale-x-100",
          )}
        />
      ) : (
        <div className="absolute inset-0 grid place-items-center" style={{ backgroundColor: tintFor(participant.identity) }}>
          <span className="grid size-16 place-items-center rounded-full border-2 border-black bg-white font-display text-3xl uppercase">
            {name.trim().charAt(0) || "?"}
          </span>
        </div>
      )}
      <div className="absolute inset-x-2 bottom-2 flex items-center gap-1.5">
        <span className="flex max-w-full items-center gap-1 truncate rounded-full bg-black/75 px-2.5 py-1 text-xs font-semibold text-white">
          {isScreen && <MonitorUp size={12} />}
          <span className="truncate">
            {name}
            {participant.isLocal && " (you)"}
            {isScreen && "’s screen"}
          </span>
        </span>
        {!isScreen && micMuted && (
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-red-600 text-white" title="Muted">
            <MicOff size={12} />
          </span>
        )}
      </div>
    </div>
  );
}

// Camera tiles for everyone in the room, plus one big tile per shared screen.
export function CallStage() {
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );
  const screens = tracks.filter((t) => t.source === Track.Source.ScreenShare && isTrackReference(t));
  const cameras = tracks.filter((t) => t.source === Track.Source.Camera);
  const keyOf = (t: TrackReferenceOrPlaceholder) =>
    `${t.participant.identity}:${t.source}:${isTrackReference(t) ? t.publication.trackSid : "ph"}`;

  if (screens.length > 0) {
    return (
      <div className="grid h-full min-h-0 grid-cols-1 gap-3 lg:grid-cols-[1fr_220px]">
        <div className="grid min-h-0 gap-3 [grid-auto-rows:minmax(0,1fr)]">
          {screens.map((t) => (
            <Tile key={keyOf(t)} trackRef={t} className="min-h-48" />
          ))}
        </div>
        <div className="flex gap-3 overflow-auto lg:flex-col">
          {cameras.map((t) => (
            <Tile key={keyOf(t)} trackRef={t} className="aspect-video w-44 shrink-0 lg:w-full" />
          ))}
        </div>
      </div>
    );
  }

  const n = cameras.length;
  return (
    <div
      className={cx(
        "grid h-full min-h-0 gap-3 [grid-auto-rows:minmax(0,1fr)]",
        n <= 1 ? "grid-cols-1" : n <= 4 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2 lg:grid-cols-3",
      )}
    >
      {cameras.map((t) => (
        <Tile key={keyOf(t)} trackRef={t} className="min-h-36" />
      ))}
    </div>
  );
}
