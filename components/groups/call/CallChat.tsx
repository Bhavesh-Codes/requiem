"use client";

import { useEffect, useRef, useState } from "react";
import type { ReceivedChatMessage } from "@livekit/components-react";
import { Send, X } from "lucide-react";
import { textareaClass } from "@/components/ui/kit";

// In-call text chat, carried over the call's own data channel: it lives as
// long as the call does and only reaches people in the room.
// The messages live in the parent so closing the panel doesn't lose them.
export function CallChat({
  chatMessages,
  send,
  isSending,
  onClose,
}: {
  chatMessages: ReceivedChatMessage[];
  send: (message: string) => Promise<unknown>;
  isSending: boolean;
  onClose: () => void;
}) {
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [chatMessages.length]);

  async function onSend(e?: React.FormEvent) {
    e?.preventDefault();
    const text = input.trim();
    if (!text || isSending) return;
    setInput("");
    await send(text);
  }

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-3xl border-2 border-black bg-white">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b-2 border-black bg-brand-pale-yellow px-4">
        <span className="flex-1 font-display text-lg tracking-tight">In-call chat</span>
        <button
          onClick={onClose}
          className="grid size-8 place-items-center rounded-full text-black/60 transition-colors hover:bg-white hover:text-black"
          aria-label="Close chat"
        >
          <X size={16} />
        </button>
      </div>
      <div ref={scrollRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
        {chatMessages.length === 0 && (
          <p className="mt-6 px-2 text-center text-sm font-medium text-black/60">
            Messages here are only seen by people in the call, and vanish when it ends.
          </p>
        )}
        {chatMessages.map((m) => {
          const mine = m.from?.isLocal;
          return (
            <div key={m.id} className={mine ? "self-end" : "self-start"}>
              {!mine && (
                <div className="mb-0.5 px-1 text-xs font-bold text-black/60">
                  {m.from?.name || m.from?.identity || "Someone"}
                </div>
              )}
              <div
                className={`max-w-[18rem] whitespace-pre-wrap break-words rounded-2xl border-2 border-black px-3 py-2 text-sm font-medium ${
                  mine ? "rounded-br-md bg-brand-pale-pink" : "rounded-bl-md bg-brand-soft-blue"
                }`}
              >
                {m.message}
              </div>
            </div>
          );
        })}
      </div>
      <form onSubmit={onSend} className="flex shrink-0 items-end gap-2 border-t-2 border-black p-3">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void onSend();
            }
          }}
          rows={2}
          placeholder="Message everyone…"
          aria-label="Message"
          className={`${textareaClass} flex-1`}
        />
        <button
          type="submit"
          disabled={!input.trim() || isSending}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-black text-white transition-colors hover:bg-brand-violet disabled:pointer-events-none disabled:opacity-40"
          aria-label="Send"
        >
          <Send size={15} />
        </button>
      </form>
    </section>
  );
}
