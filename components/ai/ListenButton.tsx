"use client";

import { useEffect, useState } from "react";

// Strip citation chips and markdown symbols so only the answer text is spoken.
export function cleanForSpeech(text: string) {
  return text
    .replace(/\[Page \d+[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[Page \d+[^\]]*\]/g, "")
    .replace(/【[^】]*Page \d+[^】]*】/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*#`_~>|]/g, "")
    .replace(/^\s*[-+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function ListenButton({ text }: { text: string }) {
  const [supported, setSupported] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    setSupported(
      typeof window !== "undefined" &&
        "speechSynthesis" in window &&
        typeof SpeechSynthesisUtterance !== "undefined",
    );
  }, []);

  // Cancel any ongoing speech on unmount.
  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  if (!supported) return null;

  function stop() {
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }

  function listen() {
    if (speaking) {
      stop();
      return;
    }
    // Cancel any ongoing speech before starting a new one.
    window.speechSynthesis.cancel();
    const cleaned = cleanForSpeech(text);
    if (!cleaned) return;
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = "en-IN";
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }

  return (
    <button
      type="button"
      onClick={listen}
      aria-label={speaking ? "Stop listening" : "Listen to this answer"}
      title={speaking ? "Stop" : "Listen"}
      className="mt-1.5 inline-flex items-center gap-1 rounded-full border-2 border-black bg-white px-2 py-0.5 text-[11px] font-bold text-black transition-colors hover:bg-brand-pale-yellow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
    >
      {speaking ? "⏹ Stop" : "🔊 Listen"}
    </button>
  );
}
