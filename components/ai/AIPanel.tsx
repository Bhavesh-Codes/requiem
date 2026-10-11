"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useUIMessages, useSmoothText, type UIMessage } from "@convex-dev/agent/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Markdown } from "./Markdown";
import { Send, X, Trash2, Sparkles, Loader2, Lightbulb, FileText, ListChecks } from "lucide-react";
import { SummaryDialog } from "./SummaryDialog";
import { QuizBuilder } from "@/components/quiz/QuizBuilder";
import { toast } from "sonner";

type Scope = "page" | "project";

function AssistantMessage({
  message,
  onCitation,
  citationLabel,
}: {
  message: UIMessage;
  onCitation: (n: number) => void;
  citationLabel: (n: number) => string;
}) {
  const [text] = useSmoothText(message.text, {
    startStreaming: message.status === "streaming",
  });
  if (!text && message.status === "streaming") {
    return <Thinking />;
  }
  return (
    <div className="text-sm text-zinc-800">
      <Markdown onCitation={onCitation} citationLabel={citationLabel}>
        {text}
      </Markdown>
    </div>
  );
}

function Thinking() {
  return (
    <div className="flex items-center gap-2 text-sm text-zinc-400">
      <Loader2 size={14} className="animate-spin" /> Reading your notes…
    </div>
  );
}

export function AIPanel({
  projectId,
  currentPageId,
  pages,
  onJumpToPage,
  onClose,
}: {
  projectId: Id<"projects">;
  currentPageId: Id<"pages"> | null;
  pages: { _id: Id<"pages">; sourceName: string | null }[];
  onJumpToPage: (id: Id<"pages">) => void;
  onClose: () => void;
}) {
  const threadId = useQuery(api.chat.getThread, { projectId });
  const send = useMutation(api.chat.send);
  const clearHistory = useMutation(api.chat.clearHistory);
  const [scope, setScope] = useState<Scope>("project");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  // "explain": the next question is answered as a simpler explanation
  const [explainMode, setExplainMode] = useState(false);
  const [dialog, setDialog] = useState<"summary" | "quiz" | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const { results: messages } = useUIMessages(
    api.chat.listMessages,
    threadId ? { threadId, projectId } : "skip",
    { initialNumItems: 40, stream: true },
  );

  const lastText = messages?.[messages.length - 1]?.text;
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages?.length, lastText]);

  const awaitingReply =
    sending || (messages?.length ?? 0) > 0 && messages![messages!.length - 1].role === "user";

  async function onSend(e?: React.FormEvent) {
    e?.preventDefault();
    const prompt = input.trim();
    if (!prompt || awaitingReply) return;
    setSending(true);
    setInput("");
    try {
      await send({
        projectId,
        prompt,
        scope,
        pageId: scope === "page" && currentPageId ? currentPageId : undefined,
        mode: explainMode ? "explain" : "ask",
      });
      setExplainMode(false);
    } catch (err) {
      console.error(err);
      toast.error("Couldn't send your question");
      setInput(prompt);
    } finally {
      setSending(false);
    }
  }

  function onCitation(n: number) {
    const page = pages[n - 1];
    if (page) onJumpToPage(page._id);
    else toast.info(`Page ${n} no longer exists`);
  }

  // PDF pages show their file name: "Page 4 · lecture.pdf"
  function citationLabel(n: number) {
    const name = pages[n - 1]?.sourceName;
    return name ? `Page ${n} · ${name}` : `Page ${n}`;
  }

  return (
    <aside className="w-[380px] shrink-0 border-l border-zinc-200 bg-white flex flex-col min-h-0">
      <div className="h-11 shrink-0 px-3 flex items-center gap-2 border-b border-zinc-200">
        <Sparkles size={15} className="text-zinc-500" />
        <span className="text-sm font-medium text-zinc-900 flex-1">Study assistant</span>
        {threadId && (
          <button
            onClick={() => void clearHistory({ projectId })}
            className="p-1.5 rounded text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100"
            title="Clear chat history"
            aria-label="Clear chat history"
          >
            <Trash2 size={14} />
          </button>
        )}
        <button
          onClick={onClose}
          className="p-1.5 rounded text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100"
          title="Close"
          aria-label="Close assistant"
        >
          <X size={15} />
        </button>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-4">
        {(!messages || messages.length === 0) && !sending && (
          <div className="text-sm text-zinc-500 text-center mt-8 px-4">
            Ask anything about your notes. Answers come only from what you wrote, with the page they came from.
          </div>
        )}
        {messages?.map((m) =>
          m.role === "user" ? (
            <div key={m.key} className="self-end max-w-[85%] rounded-2xl rounded-br-md bg-zinc-900 text-white text-sm px-3 py-2 whitespace-pre-wrap">
              {m.text}
            </div>
          ) : (
            <AssistantMessage
              key={m.key}
              message={m}
              onCitation={onCitation}
              citationLabel={citationLabel}
            />
          ),
        )}
        {awaitingReply && <Thinking />}
      </div>

      <form onSubmit={onSend} className="shrink-0 border-t border-zinc-200 p-3 flex flex-col gap-2">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setExplainMode((m) => !m)}
            aria-pressed={explainMode}
            className={`flex-1 flex items-center justify-center gap-1 rounded-lg border px-2 py-1 text-xs ${
              explainMode ? "border-amber-400 bg-amber-50 text-amber-800" : "border-zinc-200 text-zinc-600 hover:bg-zinc-50"
            }`}
            title="Explain a concept in simpler words, from your notes"
          >
            <Lightbulb size={13} /> Explain
          </button>
          <button
            type="button"
            onClick={() => setDialog("summary")}
            className="flex-1 flex items-center justify-center gap-1 rounded-lg border border-zinc-200 px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-50"
            title={scope === "page" ? "Summarise this page" : "Summarise the whole notebook"}
          >
            <FileText size={13} /> Summarize
          </button>
          <button
            type="button"
            onClick={() => setDialog("quiz")}
            className="flex-1 flex items-center justify-center gap-1 rounded-lg border border-zinc-200 px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-50"
            title="Create a quiz from your notes"
          >
            <ListChecks size={13} /> Quiz
          </button>
        </div>
        <div className="flex rounded-lg bg-zinc-100 p-0.5 text-xs" role="radiogroup" aria-label="Answer from">
          {(
            [
              ["page", "This page"],
              ["project", "Whole project"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={scope === value}
              onClick={() => setScope(value)}
              className={`flex-1 rounded-md py-1 ${
                scope === value ? "bg-white shadow-sm font-medium text-zinc-900" : "text-zinc-500"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-end gap-2">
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
            placeholder={
              explainMode
                ? "Which concept should I explain?"
                : scope === "page"
                  ? "Ask about this page…"
                  : "Ask about your notes…"
            }
            className="flex-1 resize-none rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
          />
          <button
            type="submit"
            disabled={!input.trim() || awaitingReply}
            className="rounded-lg bg-zinc-900 p-2.5 text-white hover:bg-zinc-700 disabled:opacity-40"
            aria-label="Send"
          >
            <Send size={15} />
          </button>
        </div>
      </form>
      {dialog === "summary" && (
        <SummaryDialog
          projectId={projectId}
          scope={scope === "page" && currentPageId ? "page" : "project"}
          pageId={currentPageId}
          onCitation={onCitation}
          citationLabel={citationLabel}
          onInserted={onJumpToPage}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "quiz" && (
        <QuizBuilder
          projectId={projectId}
          pageId={currentPageId}
          initialScope={scope}
          onClose={() => setDialog(null)}
        />
      )}
    </aside>
  );
}
