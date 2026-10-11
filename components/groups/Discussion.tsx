"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { cx, selectClass, textareaClass } from "@/components/ui/kit";
import { Send, Trash2, FileText, UserPlus, BookPlus, ListChecks, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

const card = "rounded-3xl border-2 border-black bg-white";

function timeAgo(at: number) {
  const s = Math.round((Date.now() - at) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(at).toLocaleDateString();
}

// The members' real-time discussion. A message can point at a library item.
export function Discussion({
  groupId,
  items,
}: {
  groupId: Id<"groups">;
  items: { _id: Id<"groupItems">; title: string }[];
}) {
  const messages = useQuery(api.groupFeed.listMessages, { groupId });
  const send = useMutation(api.groupFeed.sendMessage);
  const remove = useMutation(api.groupFeed.deleteMessage);
  const [body, setBody] = useState("");
  const [itemId, setItemId] = useState<string>("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages?.length]);

  async function onSend(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setSending(true);
    try {
      await send({ groupId, body, itemId: (itemId || undefined) as Id<"groupItems"> | undefined });
      setBody("");
      setItemId("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message.replace(/^.*ConvexError: /, "").split("\n")[0] : "Couldn't send");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className={cx(card, "flex h-[calc(100vh-220px)] min-h-[420px] flex-col overflow-hidden")}>
      <div className="border-b-2 border-black bg-brand-pale-blue px-5 py-3">
        <h3 className="font-display text-2xl tracking-tight">Discussion</h3>
        <p className="text-xs font-semibold text-black/60">Ask each other questions, share tips, plan study sessions.</p>
      </div>
      <div ref={scrollRef} className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4" data-testid="discussion">
        {messages === undefined ? (
          <p className="text-sm font-semibold text-black/50">Loading…</p>
        ) : messages.length === 0 ? (
          <p className="m-auto text-center text-sm font-semibold text-black/50">No messages yet. Start the conversation.</p>
        ) : (
          messages.map((m) => (
            <div key={m._id} className={cx("group flex max-w-[85%] flex-col", m.isMine ? "items-end self-end" : "self-start")}>
              <div className="mb-0.5 text-[11px] font-semibold text-black/45">
                {m.isMine ? "You" : m.author} · {timeAgo(m.at)}
              </div>
              <div
                className={cx(
                  "whitespace-pre-wrap break-words rounded-2xl border-2 border-black px-3 py-2 text-sm font-medium",
                  m.isMine ? "bg-black text-white" : "bg-brand-pale-yellow text-black",
                )}
              >
                {m.body}
                {m.item && (
                  <Link
                    href={`/groups/${groupId}/items/${m.item._id}`}
                    className={cx(
                      "mt-1.5 flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",
                      m.isMine ? "bg-white/15 hover:bg-white/25" : "bg-white hover:bg-brand-pale-blue",
                    )}
                  >
                    <FileText size={12} /> {m.item.title}
                  </Link>
                )}
              </div>
              {m.canDelete && (
                <button
                  onClick={() => void remove({ messageId: m._id })}
                  className="mt-0.5 flex items-center gap-0.5 text-[11px] font-semibold text-black/40 opacity-0 hover:text-red-600 group-hover:opacity-100"
                  aria-label="Delete message"
                >
                  <Trash2 size={11} /> Delete
                </button>
              )}
            </div>
          ))
        )}
      </div>
      <form onSubmit={onSend} className="flex flex-col gap-2 border-t-2 border-black p-3">
        {items.length > 0 && (
          <select
            value={itemId}
            onChange={(e) => setItemId(e.target.value)}
            className={cx(selectClass, "h-8 w-auto self-start text-xs")}
            aria-label="Refer to a library item"
          >
            <option value="">Refer to a library item (optional)</option>
            {items.map((i) => <option key={i._id} value={i._id}>{i.title}</option>)}
          </select>
        )}
        <div className="flex items-end gap-2">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            rows={2}
            maxLength={2000}
            placeholder="Message the group… (Enter to send)"
            className={cx(textareaClass, "flex-1")}
          />
          <button
            disabled={sending || !body.trim()}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-magenta text-white transition-[filter] hover:brightness-110 disabled:opacity-45"
            aria-label="Send"
          >
            <Send size={16} />
          </button>
        </div>
      </form>
    </section>
  );
}

const ROLE_WORD: Record<string, string> = { admin: "an admin", curator: "a curator", member: "a member" };

export function ActivityFeed({ groupId }: { groupId: Id<"groups"> }) {
  const activity = useQuery(api.groupFeed.listActivity, { groupId });
  return (
    <section className={cx(card, "overflow-hidden")}>
      <h3 className="border-b-2 border-black bg-brand-pale-yellow px-5 py-3 font-display text-2xl tracking-tight">Recent activity</h3>
      <ul className="flex max-h-[calc(100vh-280px)] flex-col gap-3 overflow-y-auto px-5 py-4">
        {activity === undefined && <li className="text-sm font-semibold text-black/50">Loading…</li>}
        {activity?.length === 0 && <li className="text-sm font-semibold text-black/50">Nothing yet.</li>}
        {activity?.map((a) => {
          const Icon = { joined: UserPlus, published: BookPlus, quiz: ListChecks, role: ShieldCheck }[a.kind];
          return (
            <li key={a._id} className="flex items-start gap-2 text-sm">
              <Icon size={15} className="mt-0.5 shrink-0 text-black/45" />
              <div className="min-w-0 font-medium">
                <span>
                  <strong className="font-semibold">{a.actor}</strong>{" "}
                  {a.kind === "joined" && "joined the group"}
                  {a.kind === "published" && (
                    <>added {a.itemId ? <Link href={`/groups/${groupId}/items/${a.itemId}`} className="underline">{a.detail}</Link> : a.detail}</>
                  )}
                  {a.kind === "quiz" && (
                    <>created {a.quizId ? <Link href={`/groups/${groupId}/quiz/${a.quizId}`} className="underline">{a.detail.replace(/^Quiz: /, "a quiz on ")}</Link> : a.detail}</>
                  )}
                  {a.kind === "role" && <>made {a.target} {ROLE_WORD[a.detail] ?? a.detail}</>}
                </span>
                <div className="text-[11px] font-semibold text-black/45">{timeAgo(a.at)}</div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
