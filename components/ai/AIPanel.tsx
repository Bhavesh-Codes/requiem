"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useUIMessages, useSmoothText, type UIMessage } from "@convex-dev/agent/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Markdown } from "./Markdown";
import { ListenButton } from "./ListenButton";
import { Send, X, Trash2, Sparkles, Loader2, Lightbulb, FileText, ListChecks, Maximize2, Minimize2 } from "lucide-react";
import { cx, textareaClass } from "@/components/ui/kit";
import { LogoMark } from "@/components/landing/art";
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
    <div className="text-sm font-medium leading-relaxed text-black">
      <Markdown onCitation={onCitation} citationLabel={citationLabel}>
        {text}
      </Markdown>
      <ListenButton text={text} />
    </div>
  );
}

function Thinking() {
  return (
    <div className="flex w-fit items-center gap-2 rounded-full bg-brand-pale-blue px-3 py-1.5 text-[13px] font-semibold text-black">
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
  const [width, setWidth] = useState(380);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const isExpanded = width > 460;

  const onMouseDownResize = (e: React.MouseEvent) => {
    e.preventDefault();
    dragStartRef.current = { startX: e.clientX, startWidth: width };
    setIsDragging(true);

    const onMouseMove = (moveEvent: MouseEvent) => {
      if (!dragStartRef.current) return;
      const deltaX = dragStartRef.current.startX - moveEvent.clientX;
      const newWidth = Math.min(
        Math.max(340, dragStartRef.current.startWidth + deltaX),
        Math.min(900, window.innerWidth - 200)
      );
      setWidth(newWidth);
    };

    const onMouseUp = () => {
      setIsDragging(false);
      dragStartRef.current = null;
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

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
    <aside
      style={{ width: `${width}px` }}
      className={cx(
        "relative flex min-h-0 shrink-0 flex-col border-l-2 border-black bg-white transition-[width]",
        isDragging ? "transition-none select-none" : "duration-200 ease-out"
      )}
    >
      {/* Draggable resize handle on left border */}
      <div
        onMouseDown={onMouseDownResize}
        className="group absolute -left-1.5 top-0 bottom-0 z-20 w-3 cursor-ew-resize flex items-center justify-center hover:bg-brand-violet/20"
        title="Drag to resize chat window"
      >
        <div className="h-8 w-1 rounded-full bg-black/20 group-hover:bg-brand-violet transition-colors" />
      </div>

      <div className="flex h-12 shrink-0 items-center gap-2 border-b-2 border-black bg-brand-pale-yellow px-3">
        <span className="grid size-7 place-items-center rounded-full bg-black text-white">
          <Sparkles size={14} />
        </span>
        <span className="flex-1 font-display text-lg tracking-tight">Study assistant</span>
        {threadId && (
          <button
            onClick={() => void clearHistory({ projectId })}
            className="grid size-8 place-items-center rounded-full text-black/60 transition-colors hover:bg-white hover:text-black"
            title="Clear chat history"
            aria-label="Clear chat history"
          >
            <Trash2 size={14} />
          </button>
        )}
        <button
          onClick={() => setWidth((w) => (w > 460 ? 380 : 640))}
          className="grid size-8 place-items-center rounded-full text-black/60 transition-colors hover:bg-white hover:text-black"
          title={isExpanded ? "Collapse panel" : "Expand panel"}
          aria-label={isExpanded ? "Collapse panel" : "Expand panel"}
        >
          {isExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
        <button
          onClick={onClose}
          className="grid size-8 place-items-center rounded-full text-black/60 transition-colors hover:bg-white hover:text-black"
          title="Close"
          aria-label="Close assistant"
        >
          <X size={15} />
        </button>
      </div>

      <div ref={scrollRef} className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        {(!messages || messages.length === 0) && !sending && (
          <div className="mx-auto mt-10 flex max-w-[16rem] flex-col items-center gap-3 text-center">
            <LogoMark className="size-12 text-black/80" />
            <p className="text-sm font-semibold text-black/60">
              Ask anything about your notes. Answers come only from what you wrote, with the page they came from.
            </p>
          </div>
        )}
        {messages?.map((m) =>
          m.role === "user" ? (
            <div
              key={m.key}
              className="max-w-[85%] self-end whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand-pink px-3.5 py-2 text-sm font-semibold text-black"
            >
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

      <form onSubmit={onSend} className="flex shrink-0 flex-col gap-2.5 border-t-2 border-black/10 p-3">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setExplainMode((m) => !m)}
            aria-pressed={explainMode}
            className={cx(
              "flex flex-1 items-center justify-center gap-1 rounded-full border-2 border-black px-2 py-1 text-xs font-bold transition-colors",
              explainMode ? "bg-brand-pale-yellow text-black" : "bg-white text-black hover:bg-brand-pale-yellow",
            )}
            title="Explain a concept in simpler words, from your notes"
          >
            <Lightbulb size={13} /> Explain
          </button>
          <button
            type="button"
            onClick={() => setDialog("summary")}
            className="flex flex-1 items-center justify-center gap-1 rounded-full border-2 border-black bg-white px-2 py-1 text-xs font-bold text-black transition-colors hover:bg-brand-pale-yellow"
            title={scope === "page" ? "Summarise this page" : "Summarise the whole notebook"}
          >
            <FileText size={13} /> Summarize
          </button>
          <button
            type="button"
            onClick={() => setDialog("quiz")}
            className="flex flex-1 items-center justify-center gap-1 rounded-full border-2 border-black bg-white px-2 py-1 text-xs font-bold text-black transition-colors hover:bg-brand-pale-yellow"
            title="Create a quiz from your notes"
          >
            <ListChecks size={13} /> Quiz
          </button>
        </div>
        <div
          className="grid grid-cols-2 gap-1 rounded-full bg-brand-soft-blue p-1 text-xs"
          role="radiogroup"
          aria-label="Answer from"
        >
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
              className={cx(
                "rounded-full py-1.5 font-bold transition-colors",
                scope === value ? "bg-black text-white" : "text-black/70 hover:bg-white",
              )}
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
            className={textareaClass}
          />
          <button
            type="submit"
            disabled={!input.trim() || awaitingReply}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-magenta text-white transition-[filter,transform] hover:brightness-110 active:scale-95 disabled:pointer-events-none disabled:opacity-40"
            aria-label="Send"
          >
            <Send size={16} />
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
