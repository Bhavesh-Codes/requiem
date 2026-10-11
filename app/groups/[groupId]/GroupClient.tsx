"use client";

import { use, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { AuthGate } from "@/components/AuthGate";
import { GroupChat } from "@/components/groups/GroupChat";
import { AddToLibraryDialog } from "@/components/groups/AddToLibraryDialog";
import { Discussion, ActivityFeed } from "@/components/groups/Discussion";
import { GroupQuizzes } from "@/components/groups/GroupQuizzes";
import { AccessPanel } from "@/components/groups/AccessPanel";
import { PromptDialog } from "@/components/PromptDialog";
import { GroupRole, ROLE_LABEL, can } from "@/convex/lib/groupRoles";
import {
  ArrowLeft,
  Pin,
  PinOff,
  GitFork,
  Eye,
  Flag,
  Trash2,
  FolderPlus,
  RefreshCw,
  Users,
  Plus,
  Globe,
  Lock,
} from "lucide-react";
import { toast } from "sonner";

type Tab = "library" | "discussion" | "quizzes" | "members" | "review" | "access" | "settings";
type Role = GroupRole;

const KIND_LABEL = { notebook: "Notebook", pdf: "PDF", image: "Photos", document: "Document" } as const;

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
  const [adding, setAdding] = useState(false);
  const canCurate = can(role, "moderate");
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
      <div className="flex items-center gap-2">
        <button onClick={() => setAdding(true)} className="flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm text-white hover:bg-zinc-700">
          <Plus size={14} /> Add to library
        </button>
        {canCurate && (
          <button onClick={() => setNewCollection(true)} className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm hover:bg-zinc-50">
            <FolderPlus size={14} /> New collection
          </button>
        )}
      </div>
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
                        {KIND_LABEL[item.kind]} · {item.pageCount} page{item.pageCount === 1 ? "" : "s"} · by {item.authorName}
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
      {adding && <AddToLibraryDialog groupId={groupId} canPublish={can(role, "publish")} onClose={() => setAdding(false)} />}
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

function Members({ groupId, role, curatorRequest }: { groupId: Id<"groups">; role: Role; curatorRequest: { note: string; at: number } | null }) {
  const router = useRouter();
  const members = useQuery(api.groups.listMembers, { groupId });
  const leave = useMutation(api.groups.leave);
  const requestCurator = useMutation(api.groups.requestCurator);
  const cancelRequest = useMutation(api.groups.cancelCuratorRequest);
  const [asking, setAsking] = useState(false);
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
    <div className="flex flex-col gap-4 max-w-2xl">
      {role === "member" && (
        <div className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900 flex items-center gap-3">
          {curatorRequest ? (
            <>
              <span className="flex-1">You asked to become a curator. An admin will look at it.</span>
              <button onClick={() => void run(() => cancelRequest({ groupId }), "Request withdrawn")} className="text-xs underline">Withdraw</button>
            </>
          ) : (
            <>
              <span className="flex-1">Curators add material without waiting for review and help organise the library.</span>
              <button onClick={() => setAsking(true)} className="rounded-lg bg-violet-600 text-white px-3 py-1.5 text-xs hover:bg-violet-700">Request curator role</button>
            </>
          )}
        </div>
      )}
      <ul className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-100">
        {members.map((m) => (
          <li key={m.userId} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <span className="flex-1 truncate">{m.name}{m.isMe && <span className="text-zinc-400"> (you)</span>}</span>
            <span className="text-xs rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-600">{ROLE_LABEL[m.role]}</span>
          </li>
        ))}
      </ul>
      {can(role, "manageMembers") && <p className="text-xs text-zinc-500">Change roles and handle requests on the Roles &amp; access tab.</p>}
      {role !== "owner" ? (
        <button
          onClick={() => confirm("Leave this group?") && run(async () => { await leave({ groupId }); router.push("/groups"); }, "You left the group")}
          className="self-start text-sm text-red-600 hover:underline"
        >
          Leave group
        </button>
      ) : (
        <p className="text-xs text-zinc-500">To leave, first make another member the owner.</p>
      )}
      {asking && (
        <PromptDialog
          title="Ask to become a curator"
          placeholder="Why? e.g. I'm the class rep and have the lecture slides"
          confirmLabel="Send request"
          onConfirm={async (note) => {
            setAsking(false);
            await run(() => requestCurator({ groupId, note }), "Request sent to the admins");
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
}

function Review({ groupId }: { groupId: Id<"groups"> }) {
  const pending = useQuery(api.groupItems.listPending, { groupId });
  const review = useMutation(api.groupItems.review);
  const resolve = useMutation(api.groupItems.resolveReport);
  if (!pending) return <p className="text-sm text-zinc-400">Loading…</p>;
  const empty = pending.items.length + pending.reports.length === 0;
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

function Settings({ group }: { group: { _id: Id<"groups">; name: string; description: string; visibility: "public" | "private" } }) {
  const router = useRouter();
  const update = useMutation(api.groups.updateSettings);
  const regenerate = useMutation(api.groups.regenerateInvite);
  const del = useMutation(api.groups.deleteGroup);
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
            });
            toast.success("Settings saved");
          } catch (err) {
            toast.error(errText(err));
          }
        }}
      >
        <input name="name" defaultValue={group.name} className="rounded-lg border border-zinc-300 px-3 py-2 text-sm" aria-label="Group name" />
        <textarea name="description" defaultValue={group.description} rows={2} className="rounded-lg border border-zinc-300 px-3 py-2 text-sm resize-none" aria-label="Description" />
        <label className="text-xs text-zinc-600 flex flex-col gap-1">
          Visibility
          <select name="visibility" defaultValue={group.visibility} className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm" aria-label="Visibility">
            <option value="public">Public: anyone can join instantly</option>
            <option value="private">Private: joining needs an admin&apos;s approval</option>
          </select>
        </label>
        <p className="text-xs text-zinc-500">Making a private group public lets in everyone who is waiting.</p>
        <button className="self-start rounded-lg bg-zinc-900 text-white px-3 py-1.5 text-sm">Save</button>
      </form>
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-zinc-700">Invite link</h3>
        <p className="text-xs text-zinc-500">The link is on the Roles &amp; access tab. Resetting it stops the old link from working.</p>
        <button
          onClick={() => void regenerate({ groupId: group._id }).then(() => toast.success("New invite link created"))}
          className="self-start flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm hover:bg-zinc-50"
        >
          <RefreshCw size={13} /> Reset invite link
        </button>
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
  const items = lib?.items ?? [];
  const count = (n: number) => (n ? ` (${n})` : "");
  const tabs: [Tab, string][] = [
    ["library", "Library"],
    ["discussion", "Discussion"],
    ["quizzes", "Quizzes"],
    ["members", "Members"],
    ...(can(role, "moderate") ? ([["review", `Review${count(group.reviewCount)}`]] as [Tab, string][]) : []),
    ...(can(role, "manageMembers") ? ([["access", `Roles & access${count(group.requestCount)}`]] as [Tab, string][]) : []),
    ...(can(role, "settings") ? ([["settings", "Settings"]] as [Tab, string][]) : []),
  ];
  return (
    <div className="min-h-screen bg-zinc-50">
      <header className="sticky top-0 z-10 bg-white border-b border-zinc-200 px-6 py-3 flex items-center gap-3">
        <Link href="/groups" className="text-zinc-400 hover:text-zinc-900" aria-label="Back to groups"><ArrowLeft size={18} /></Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-semibold text-zinc-900 truncate">{group.name}</h1>
          <p className="text-xs text-zinc-500 flex items-center gap-1.5">
            {group.visibility === "public" ? <Globe size={12} /> : <Lock size={12} />}
            {group.visibility === "public" ? "Public" : "Private"}
            <span>·</span>
            <Users size={12} /> {group.memberCount}
            <span>·</span>
            you are {role === "owner" ? "the owner" : role === "admin" ? "an admin" : `a ${role}`}
          </p>
        </div>
      </header>
      <nav className="bg-white border-b border-zinc-200 px-6 flex gap-4 overflow-x-auto" role="tablist">
        {tabs.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={`py-2.5 text-sm whitespace-nowrap border-b-2 ${tab === key ? "border-zinc-900 text-zinc-900 font-medium" : "border-transparent text-zinc-500 hover:text-zinc-800"}`}>
            {label}
          </button>
        ))}
      </nav>
      <main className="mx-auto max-w-6xl px-6 py-6">
        {tab === "library" && (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-6 items-start">
            <Library groupId={groupId} role={role} />
            <GroupChat groupId={groupId} items={items} />
          </div>
        )}
        {tab === "discussion" && (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6 items-start">
            <Discussion groupId={groupId} items={items} />
            <ActivityFeed groupId={groupId} />
          </div>
        )}
        {tab === "quizzes" && <GroupQuizzes groupId={groupId} canCreate={can(role, "createQuiz")} items={items} />}
        {tab === "members" && <Members groupId={groupId} role={role} curatorRequest={group.myCuratorRequest} />}
        {tab === "review" && can(role, "moderate") && <Review groupId={groupId} />}
        {tab === "access" && can(role, "manageMembers") && (
          <AccessPanel groupId={groupId} myRole={role} visibility={group.visibility} inviteCode={group.inviteCode} />
        )}
        {tab === "settings" && can(role, "settings") && <Settings group={group} />}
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
