"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useUIMessages, useSmoothText, type UIMessage } from "@convex-dev/agent/react";
import { useRouter } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Markdown } from "@/components/ai/Markdown";
import { Send, Trash2, Library, Loader2 } from "lucide-react";
import { textareaClass } from "@/components/ui/kit";
import { toast } from "sonner";

function Answer({
  message,
  onGroupCitation,
}: {
  message: UIMessage;
  onGroupCitation: (n: number, title: string) => void;
}) {
  const [text] = useSmoothText(message.text, { startStreaming: message.status === "streaming" });
  if (!text && message.status === "streaming") return <Thinking />;
  return (
    <div className="text-sm font-medium text-black">
      <Markdown onGroupCitation={onGroupCitation}>{text}</Markdown>
    </div>
  );
}

function Thinking() {
  return (
    <div className="flex items-center gap-2 text-sm font-semibold text-black/50">
      <Loader2 size={14} className="animate-spin" /> Searching the library…
    </div>
  );
}

// "Ask the group library": answers only from approved items, with citations.
export function GroupChat({
  groupId,
  items,
}: {
  groupId: Id<"groups">;
  items: { _id: Id<"groupItems">; title: string }[];
}) {
  const router = useRouter();
  const threadId = useQuery(api.groupChat.getThread, { groupId });
  const send = useMutation(api.groupChat.send);
  const clear = useMutation(api.groupChat.clearHistory);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { results: messages } = useUIMessages(
    api.groupChat.listMessages,
    threadId ? { threadId, groupId } : "skip",
    { initialNumItems: 40, stream: true },
  );
  const lastText = messages?.[messages.length - 1]?.text;
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages?.length, lastText]);

  const awaiting =
    sending || ((messages?.length ?? 0) > 0 && messages![messages!.length - 1].role === "user");

  function onGroupCitation(n: number, title: string) {
    const item = items.find((i) => i.title.toLowerCase() === title.trim().toLowerCase());
    if (item) router.push(`/groups/${groupId}/items/${item._id}?page=${n}`);
    else toast.info(`"${title}" is no longer in the library`);
  }

  async function onSend(e?: React.FormEvent) {
    e?.preventDefault();
    const prompt = input.trim();
    if (!prompt || awaiting) return;
    setSending(true);
    setInput("");
    try {
      await send({ groupId, prompt });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't send your question");
      setInput(prompt);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="overflow-hidden rounded-3xl border-2 border-black bg-white flex flex-col h-[560px] shadow-pop-black">
      <div className="h-12 shrink-0 px-4 flex items-center gap-2 border-b-2 border-black bg-brand-pale-yellow">
        <Library size={16} />
        <span className="font-display text-lg tracking-tight flex-1">Ask the group library</span>
        {threadId && (
          <button
            onClick={() => void clear({ groupId })}
            className="grid size-8 place-items-center rounded-full text-black/60 transition-colors hover:bg-black/10 hover:text-black"
            aria-label="Clear chat history"
            title="Clear chat history"
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-4">
        {(!messages || messages.length === 0) && !sending && (
          <p className="text-sm font-medium text-black/60 text-center mt-8 px-4">
            Answers come only from approved items in this group&apos;s library, with the page they came from.
            Members&apos; private annotations are never included.
          </p>
        )}
        {messages?.map((m) =>
          m.role === "user" ? (
            <div key={m.key} className="self-end max-w-[85%] rounded-2xl rounded-br-md bg-brand-pale-pink border-2 border-black text-black font-medium text-sm px-3 py-2 whitespace-pre-wrap">
              {m.text}
            </div>
          ) : (
            <Answer key={m.key} message={m} onGroupCitation={onGroupCitation} />
          ),
        )}
        {awaiting && <Thinking />}
      </div>
      <form onSubmit={onSend} className="shrink-0 border-t-2 border-black p-3 flex items-end gap-2">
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
          placeholder="Ask the library…"
          className={`${textareaClass} flex-1`}
        />
        <button
          type="submit"
          disabled={!input.trim() || awaiting}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-black text-white transition-colors hover:bg-brand-violet disabled:pointer-events-none disabled:opacity-40"
          aria-label="Send"
        >
          <Send size={15} />
        </button>
      </form>
    </section>
  );
}
