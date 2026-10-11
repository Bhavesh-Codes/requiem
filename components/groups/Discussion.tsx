"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Send, Trash2, FileText, UserPlus, BookPlus, ListChecks, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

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
    <section className="rounded-xl border border-zinc-200 bg-white flex flex-col h-[calc(100vh-200px)] min-h-[420px]">
      <div className="px-4 py-2.5 border-b border-zinc-100">
        <h3 className="text-sm font-semibold text-zinc-800">Discussion</h3>
        <p className="text-xs text-zinc-500">Ask each other questions, share tips, plan study sessions.</p>
      </div>
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-3" data-testid="discussion">
        {messages === undefined ? (
          <p className="text-sm text-zinc-400">Loading…</p>
        ) : messages.length === 0 ? (
          <p className="text-sm text-zinc-500 m-auto text-center">No messages yet. Start the conversation.</p>
        ) : (
          messages.map((m) => (
            <div key={m._id} className={`group flex flex-col max-w-[85%] ${m.isMine ? "self-end items-end" : "self-start"}`}>
              <div className="text-[11px] text-zinc-400 mb-0.5">
                {m.isMine ? "You" : m.author} · {timeAgo(m.at)}
              </div>
              <div className={`rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words ${m.isMine ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-900"}`}>
                {m.body}
                {m.item && (
                  <Link
                    href={`/groups/${groupId}/items/${m.item._id}`}
                    className={`mt-1.5 flex items-center gap-1 rounded-lg px-2 py-1 text-xs ${m.isMine ? "bg-white/15 hover:bg-white/25" : "bg-white hover:bg-zinc-50 border border-zinc-200"}`}
                  >
                    <FileText size={12} /> {m.item.title}
                  </Link>
                )}
              </div>
              {m.canDelete && (
                <button
                  onClick={() => void remove({ messageId: m._id })}
                  className="opacity-0 group-hover:opacity-100 text-[11px] text-zinc-400 hover:text-red-600 mt-0.5 flex items-center gap-0.5"
                  aria-label="Delete message"
                >
                  <Trash2 size={11} /> Delete
                </button>
              )}
            </div>
          ))
        )}
      </div>
      <form onSubmit={onSend} className="border-t border-zinc-100 p-3 flex flex-col gap-2">
        {items.length > 0 && (
          <select value={itemId} onChange={(e) => setItemId(e.target.value)} className="self-start rounded-md border border-zinc-200 px-1.5 py-0.5 text-xs text-zinc-600" aria-label="Refer to a library item">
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
            className="flex-1 resize-none rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
          />
          <button disabled={sending || !body.trim()} className="rounded-lg bg-zinc-900 p-2.5 text-white hover:bg-zinc-700 disabled:opacity-40" aria-label="Send">
            <Send size={15} />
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
    <section className="rounded-xl border border-zinc-200 bg-white">
      <h3 className="px-4 py-2.5 border-b border-zinc-100 text-sm font-semibold text-zinc-800">Recent activity</h3>
      <ul className="px-4 py-2 flex flex-col gap-2.5 max-h-[calc(100vh-260px)] overflow-y-auto">
        {activity === undefined && <li className="text-sm text-zinc-400">Loading…</li>}
        {activity?.length === 0 && <li className="text-sm text-zinc-500">Nothing yet.</li>}
        {activity?.map((a) => {
          const Icon = { joined: UserPlus, published: BookPlus, quiz: ListChecks, role: ShieldCheck }[a.kind];
          return (
            <li key={a._id} className="flex items-start gap-2 text-sm">
              <Icon size={14} className="mt-0.5 shrink-0 text-zinc-400" />
              <div className="min-w-0">
                <span className="text-zinc-800">
                  <strong className="font-medium">{a.actor}</strong>{" "}
                  {a.kind === "joined" && "joined the group"}
                  {a.kind === "published" && (
                    <>added {a.itemId ? <Link href={`/groups/${groupId}/items/${a.itemId}`} className="underline">{a.detail}</Link> : a.detail}</>
                  )}
                  {a.kind === "quiz" && (
                    <>created {a.quizId ? <Link href={`/groups/${groupId}/quiz/${a.quizId}`} className="underline">{a.detail.replace(/^Quiz: /, "a quiz on ")}</Link> : a.detail}</>
                  )}
                  {a.kind === "role" && <>made {a.target} {ROLE_WORD[a.detail] ?? a.detail}</>}
                </span>
                <div className="text-[11px] text-zinc-400">{timeAgo(a.at)}</div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
