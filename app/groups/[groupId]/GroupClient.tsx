"use client";

import { use, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { AuthGate } from "@/components/AuthGate";
import { GroupChat } from "@/components/groups/GroupChat";
import { PromptDialog } from "@/components/PromptDialog";
import {
  ArrowLeft,
  Pin,
  PinOff,
  GitFork,
  Eye,
  Flag,
  Trash2,
  FolderPlus,
  Copy,
  RefreshCw,
  Users,
} from "lucide-react";
import { toast } from "sonner";

type Tab = "library" | "members" | "pending" | "settings";
type Role = "owner" | "curator" | "member";

function errText(err: unknown) {
  if (err && typeof err === "object" && "data" in err && typeof err.data === "string") return err.data;
  return err instanceof Error ? err.message.replace(/^.*ConvexError: /, "").split("\n")[0] : "Something went wrong";
}

function ReportDialog({ itemId, onClose }: { itemId: Id<"groupItems">; onClose: () => void }) {
  const report = useMutation(api.groupItems.report);
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="bg-white rounded-xl p-6 max-w-sm w-full shadow-lg flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          try {
            await report({
              itemId,
              reason: f.get("reason") as "copyright" | "inappropriate" | "other",
              details: String(f.get("details") ?? ""),
            });
            toast.success("Reported. A curator will review it.");
            onClose();
          } catch (err) {
            toast.error(errText(err));
          }
        }}
      >
        <h3 className="font-semibold text-zinc-900">Report this item</h3>
        <select name="reason" className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm">
          <option value="copyright">Copyright infringement</option>
          <option value="inappropriate">Inappropriate content</option>
          <option value="other">Something else</option>
        </select>
        <textarea name="details" rows={3} placeholder="Details (optional)" className="rounded-lg border border-zinc-300 px-3 py-2 text-sm resize-none" />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-1.5 text-sm border border-zinc-200">Cancel</button>
          <button className="rounded-lg px-3 py-1.5 text-sm bg-red-600 text-white">Report</button>
        </div>
      </form>
    </div>
  );
}

function Library({ groupId, role }: { groupId: Id<"groups">; role: Role }) {
  const router = useRouter();
  const lib = useQuery(api.groupItems.listLibrary, { groupId });
  const fork = useMutation(api.groupItems.fork);
  const setPinned = useMutation(api.groupItems.setPinned);
  const setCollection = useMutation(api.groupItems.setCollection);
  const remove = useMutation(api.groupItems.remove);
  const createCollection = useMutation(api.groupItems.createCollection);
  const deleteCollection = useMutation(api.groupItems.deleteCollection);
  const [reporting, setReporting] = useState<Id<"groupItems"> | null>(null);
  const [newCollection, setNewCollection] = useState(false);
  const canCurate = role !== "member";
  if (!lib) return <p className="text-sm text-zinc-400">Loading library…</p>;

  const sorted = [...lib.items].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.publishedAt - a.publishedAt);
  const sections = [
    ...lib.collections.map((c) => ({ id: c._id as string | null, name: c.name, items: sorted.filter((i) => i.collectionId === c._id) })),
    { id: null, name: lib.collections.length ? "Uncategorised" : "All items", items: sorted.filter((i) => !i.collectionId || !lib.collections.some((c) => c._id === i.collectionId)) },
  ];

  return (
    <div className="flex flex-col gap-6">
      {lib.myPending.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Waiting for review: {lib.myPending.map((i) => i.title).join(", ")}
        </div>
      )}
      {canCurate && (
        <button onClick={() => setNewCollection(true)} className="self-start flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm hover:bg-zinc-50">
          <FolderPlus size={14} /> New collection
        </button>
      )}
      {sections.map((s) => (
        <section key={s.id ?? "none"}>
          <div className="flex items-center gap-2 mb-2">
            <h3 className="text-sm font-semibold text-zinc-700">{s.name}</h3>
            {canCurate && s.id && (
              <button onClick={() => void deleteCollection({ collectionId: s.id as Id<"groupCollections"> })} className="text-zinc-300 hover:text-red-600" aria-label={`Delete collection ${s.name}`}>
                <Trash2 size={12} />
              </button>
            )}
          </div>
          {s.items.length === 0 ? (
            <p className="text-xs text-zinc-400">Nothing here yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {s.items.map((item) => (
                <div key={item._id} data-testid="library-item" className="rounded-xl border border-zinc-200 bg-white p-4 flex flex-col gap-2">
                  <div className="flex items-start gap-2">
                    {item.pinned && <Pin size={13} className="text-amber-600 mt-0.5 shrink-0" />}
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-zinc-900 truncate">{item.title}</div>
                      <div className="text-xs text-zinc-500">
                        {item.kind === "pdf" ? "PDF" : "Notebook"} · {item.pageCount} page{item.pageCount === 1 ? "" : "s"} · by {item.authorName}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-wrap">
                    <Link href={`/groups/${groupId}/items/${item._id}`} className="flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-xs hover:bg-zinc-50"><Eye size={12} /> View</Link>
                    <button
                      onClick={async () => {
                        try {
                          const projectId = await fork({ itemId: item._id });
                          toast.success("Forked into your notebooks");
                          router.push(`/project/${projectId}`);
                        } catch (err) {
                          toast.error(errText(err));
                        }
                      }}
                      className="flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-xs hover:bg-zinc-50"
                    >
                      <GitFork size={12} /> Fork
                    </button>
                    <button onClick={() => setReporting(item._id)} className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-50" aria-label="Report">
                      <Flag size={12} />
                    </button>
                    {canCurate && (
                      <>
                        <button onClick={() => void setPinned({ itemId: item._id, pinned: !item.pinned })} className="rounded-md px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-50" aria-label={item.pinned ? "Unpin" : "Pin"}>
                          {item.pinned ? <PinOff size={12} /> : <Pin size={12} />}
                        </button>
                        {lib.collections.length > 0 && (
                          <select
                            value={item.collectionId ?? ""}
                            onChange={(e) => void setCollection({ itemId: item._id, collectionId: (e.target.value || null) as Id<"groupCollections"> | null })}
                            className="rounded-md border border-zinc-200 px-1 py-0.5 text-xs"
                            aria-label="Collection"
                          >
                            <option value="">No collection</option>
                            {lib.collections.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                          </select>
                        )}
                        <button
                          onClick={async () => {
                            if (!confirm(`Remove "${item.title}" from the group?`)) return;
                            await remove({ itemId: item._id });
                            toast.success("Removed");
                          }}
                          className="rounded-md px-2 py-1 text-xs text-zinc-400 hover:text-red-600 hover:bg-red-50"
                          aria-label="Remove item"
                        >
                          <Trash2 size={12} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ))}
      {reporting && <ReportDialog itemId={reporting} onClose={() => setReporting(null)} />}
      {newCollection && (
        <PromptDialog
          title="New collection"
          placeholder="e.g. Unit 3"
          confirmLabel="Create"
          onConfirm={async (name) => {
            setNewCollection(false);
            try {
              await createCollection({ groupId, name });
            } catch (err) {
              toast.error(errText(err));
            }
          }}
          onCancel={() => setNewCollection(false)}
        />
      )}
    </div>
  );
}

function Members({ groupId, role }: { groupId: Id<"groups">; role: Role }) {
  const router = useRouter();
  const members = useQuery(api.groups.listMembers, { groupId });
  const setRole = useMutation(api.groups.setRole);
  const removeMember = useMutation(api.groups.removeMember);
  const transfer = useMutation(api.groups.transferOwnership);
  const leave = useMutation(api.groups.leave);
  if (!members) return <p className="text-sm text-zinc-400">Loading members…</p>;
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
    } catch (err) {
      toast.error(errText(err));
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <ul className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-100">
        {members.map((m) => (
          <li key={m.userId} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <span className="flex-1 truncate">{m.name}{m.isMe && <span className="text-zinc-400"> (you)</span>}</span>
            <span className="text-xs rounded-full bg-zinc-100 px-2 py-0.5 capitalize text-zinc-600">{m.role}</span>
            {role === "owner" && !m.isMe && m.role !== "owner" && (
              <>
                <button onClick={() => run(() => setRole({ groupId, userId: m.userId, role: m.role === "curator" ? "member" : "curator" }), "Role updated")} className="text-xs rounded-md border border-zinc-200 px-2 py-1 hover:bg-zinc-50">
                  {m.role === "curator" ? "Revoke curator" : "Make curator"}
                </button>
                <button onClick={() => confirm(`Make ${m.name} the owner? You'll become a curator.`) && run(() => transfer({ groupId, userId: m.userId }), "Ownership transferred")} className="text-xs rounded-md border border-zinc-200 px-2 py-1 hover:bg-zinc-50">
                  Make owner
                </button>
              </>
            )}
            {!m.isMe && m.role !== "owner" && (role === "owner" || (role === "curator" && m.role === "member")) && (
              <button onClick={() => confirm(`Remove ${m.name} from the group?`) && run(() => removeMember({ groupId, userId: m.userId }), "Member removed")} className="text-xs rounded-md px-2 py-1 text-zinc-400 hover:text-red-600 hover:bg-red-50">
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {role !== "owner" && (
        <button
          onClick={() => confirm("Leave this group?") && run(async () => { await leave({ groupId }); router.push("/groups"); }, "You left the group")}
          className="self-start text-sm text-red-600 hover:underline"
        >
          Leave group
        </button>
      )}
      {role === "owner" && <p className="text-xs text-zinc-500">To leave, first make another member the owner.</p>}
    </div>
  );
}

function Pending({ groupId }: { groupId: Id<"groups"> }) {
  const pending = useQuery(api.groupItems.listPending, { groupId });
  const joins = useQuery(api.groups.listJoinRequests, { groupId });
  const review = useMutation(api.groupItems.review);
  const respond = useMutation(api.groups.respondToJoin);
  const resolve = useMutation(api.groupItems.resolveReport);
  if (!pending || !joins) return <p className="text-sm text-zinc-400">Loading…</p>;
  const empty = pending.items.length + joins.length + pending.reports.length === 0;
  return (
    <div className="flex flex-col gap-6">
      {empty && <p className="text-sm text-zinc-500">Nothing waiting for review.</p>}
      {pending.items.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold text-zinc-700 mb-2">Submissions</h3>
          <ul className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-100">
            {pending.items.map((i) => (
              <li key={i._id} data-testid="pending-item" className="flex items-center gap-2 px-4 py-2.5 text-sm">
                <span className="flex-1 truncate">{i.title} <span className="text-zinc-400">· {i.pageCount} pages · by {i.authorName}</span></span>
                <Link href={`/groups/${groupId}/items/${i._id}`} className="text-xs rounded-md border border-zinc-200 px-2 py-1 hover:bg-zinc-50">Preview</Link>
                <button onClick={() => void review({ itemId: i._id, approve: true })} className="text-xs rounded-md bg-emerald-600 text-white px-2 py-1">Approve</button>
                <button onClick={() => void review({ itemId: i._id, approve: false })} className="text-xs rounded-md border border-zinc-200 px-2 py-1 text-red-600">Reject</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {joins.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold text-zinc-700 mb-2">Join requests</h3>
          <ul className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-100">
            {joins.map((j) => (
              <li key={j.userId} className="flex items-center gap-2 px-4 py-2.5 text-sm">
                <span className="flex-1 truncate">{j.name}</span>
                <button onClick={() => void respond({ groupId, userId: j.userId, approve: true })} className="text-xs rounded-md bg-emerald-600 text-white px-2 py-1">Approve</button>
                <button onClick={() => void respond({ groupId, userId: j.userId, approve: false })} className="text-xs rounded-md border border-zinc-200 px-2 py-1 text-red-600">Decline</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {pending.reports.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold text-zinc-700 mb-2">Reports</h3>
          <ul className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-100">
            {pending.reports.map((r) => (
              <li key={r._id} className="flex items-center gap-2 px-4 py-2.5 text-sm">
                <span className="flex-1 min-w-0">
                  <span className="font-medium">{r.itemTitle}</span>
                  <span className="text-zinc-500"> · {r.reason} · by {r.reportedBy}</span>
                  {r.details && <span className="block text-xs text-zinc-500 truncate">{r.details}</span>}
                </span>
                <Link href={`/groups/${groupId}/items/${r.itemId}`} className="text-xs rounded-md border border-zinc-200 px-2 py-1 hover:bg-zinc-50">View</Link>
                <button onClick={() => void resolve({ reportId: r._id, removeItem: false })} className="text-xs rounded-md border border-zinc-200 px-2 py-1">Dismiss</button>
                <button onClick={() => void resolve({ reportId: r._id, removeItem: true })} className="text-xs rounded-md bg-red-600 text-white px-2 py-1">Remove item</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Settings({ group }: { group: { _id: Id<"groups">; name: string; description: string; visibility: "public" | "private"; joinMode: "open" | "approval" | "invite"; inviteCode: string | null } }) {
  const router = useRouter();
  const update = useMutation(api.groups.updateSettings);
  const regenerate = useMutation(api.groups.regenerateInvite);
  const del = useMutation(api.groups.deleteGroup);
  const link = typeof window !== "undefined" && group.inviteCode ? `${window.location.origin}/join/${group.inviteCode}` : "";
  return (
    <div className="flex flex-col gap-6 max-w-lg">
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          try {
            await update({
              groupId: group._id,
              name: String(f.get("name")),
              description: String(f.get("description")),
              visibility: f.get("visibility") as "public" | "private",
              joinMode: f.get("joinMode") as "open" | "approval" | "invite",
            });
            toast.success("Settings saved");
          } catch (err) {
            toast.error(errText(err));
          }
        }}
      >
        <input name="name" defaultValue={group.name} className="rounded-lg border border-zinc-300 px-3 py-2 text-sm" aria-label="Group name" />
        <textarea name="description" defaultValue={group.description} rows={2} className="rounded-lg border border-zinc-300 px-3 py-2 text-sm resize-none" aria-label="Description" />
        <select name="visibility" defaultValue={group.visibility} className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm" aria-label="Visibility">
          <option value="public">Public</option>
          <option value="private">Private</option>
        </select>
        <select name="joinMode" defaultValue={group.joinMode} className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm" aria-label="Join mode">
          <option value="open">Open</option>
          <option value="approval">Approval required</option>
          <option value="invite">Invite-only</option>
        </select>
        <button className="self-start rounded-lg bg-zinc-900 text-white px-3 py-1.5 text-sm">Save</button>
      </form>
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-zinc-700">Invite link</h3>
        <div className="flex items-center gap-2">
          <code className="flex-1 truncate rounded bg-zinc-100 px-2 py-1 text-xs" data-testid="invite-link">{link}</code>
          <button onClick={() => void navigator.clipboard.writeText(link).then(() => toast.success("Copied"))} className="rounded-md border border-zinc-200 p-1.5" aria-label="Copy invite link"><Copy size={13} /></button>
          <button onClick={() => void regenerate({ groupId: group._id })} className="rounded-md border border-zinc-200 p-1.5" aria-label="New invite link" title="Make a new link (the old one stops working)"><RefreshCw size={13} /></button>
        </div>
        <p className="text-xs text-zinc-500">Code: {group.inviteCode}. Anyone with the link joins directly.</p>
      </section>
      <section>
        <button
          onClick={async () => {
            if (!confirm(`Delete "${group.name}" and its library? Members' forks are kept.`)) return;
            await del({ groupId: group._id });
            router.push("/groups");
          }}
          className="text-sm text-red-600 hover:underline"
        >
          Delete group
        </button>
      </section>
    </div>
  );
}

function Group({ groupId }: { groupId: Id<"groups"> }) {
  const group = useQuery(api.groups.get, { groupId });
  const lib = useQuery(api.groupItems.listLibrary, group ? { groupId } : "skip");
  const [tab, setTab] = useState<Tab>("library");
  if (group === undefined) return <div className="min-h-screen flex items-center justify-center text-zinc-400">Loading group…</div>;
  const role = group.myRole;
  const tabs: [Tab, string][] = [
    ["library", "Library"],
    ["members", "Members"],
    ...(role !== "member" ? ([["pending", `Pending${group.pendingCount ? ` (${group.pendingCount})` : ""}`]] as [Tab, string][]) : []),
    ...(role === "owner" ? ([["settings", "Settings"]] as [Tab, string][]) : []),
  ];
  return (
    <div className="min-h-screen bg-zinc-50">
      <header className="sticky top-0 z-10 bg-white border-b border-zinc-200 px-6 py-3 flex items-center gap-3">
        <Link href="/groups" className="text-zinc-400 hover:text-zinc-900" aria-label="Back to groups"><ArrowLeft size={18} /></Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-semibold text-zinc-900 truncate">{group.name}</h1>
          <p className="text-xs text-zinc-500 flex items-center gap-1"><Users size={12} /> {group.memberCount} · you are {role === "owner" ? "the owner" : `a ${role}`}</p>
        </div>
      </header>
      <nav className="bg-white border-b border-zinc-200 px-6 flex gap-4" role="tablist">
        {tabs.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={`py-2.5 text-sm border-b-2 ${tab === key ? "border-zinc-900 text-zinc-900 font-medium" : "border-transparent text-zinc-500 hover:text-zinc-800"}`}>
            {label}
          </button>
        ))}
      </nav>
      <main className="mx-auto max-w-6xl px-6 py-6">
        {tab === "library" && (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-6 items-start">
            <Library groupId={groupId} role={role} />
            <GroupChat groupId={groupId} items={lib?.items ?? []} />
          </div>
        )}
        {tab === "members" && <Members groupId={groupId} role={role} />}
        {tab === "pending" && role !== "member" && <Pending groupId={groupId} />}
        {tab === "settings" && role === "owner" && <Settings group={group} />}
      </main>
    </div>
  );
}

export function GroupClient({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = use(params);
  return (
    <AuthGate>
      <Group groupId={groupId as Id<"groups">} />
    </AuthGate>
  );
}
