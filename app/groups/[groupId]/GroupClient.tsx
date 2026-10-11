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
  AppLogo,
  Button,
  Chip,
  Dialog,
  Loading,
  buttonClass,
  cx,
  inputClass,
  selectClass,
  textareaClass,
} from "@/components/ui/kit";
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

// Card tints, picked from the item id so an item keeps its colour.
const TINTS = ["#c2b4eb", "#a4f6f8", "#faed8f", "#feb6fa", "#fbbe63", "#b8f5b1"];
function tintFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

const panel = "overflow-hidden rounded-3xl border-2 border-black bg-white divide-y divide-black/10";
const iconAction =
  "grid size-8 place-items-center rounded-full border-2 border-black bg-white transition-colors hover:bg-brand-pale-yellow";
const subHeading = "mb-3 font-display text-2xl tracking-tight";
const smallAction = buttonClass("outline", "sm");

function ReportDialog({ itemId, onClose }: { itemId: Id<"groupItems">; onClose: () => void }) {
  const report = useMutation(api.groupItems.report);
  return (
    <Dialog title="Report this item" onClose={onClose}>
      <form
        className="flex flex-col gap-3"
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
        <select name="reason" className={selectClass} aria-label="Reason">
          <option value="copyright">Copyright infringement</option>
          <option value="inappropriate">Inappropriate content</option>
          <option value="other">Something else</option>
        </select>
        <textarea name="details" rows={3} placeholder="Details (optional)" className={textareaClass} />
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="danger">
            Report
          </Button>
        </div>
      </form>
    </Dialog>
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
  if (!lib) return <p className="text-sm font-semibold text-black/50">Loading library…</p>;

  const sorted = [...lib.items].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.publishedAt - a.publishedAt);
  const sections = [
    ...lib.collections.map((c) => ({ id: c._id as string | null, name: c.name, items: sorted.filter((i) => i.collectionId === c._id) })),
    { id: null, name: lib.collections.length ? "Uncategorised" : "All items", items: sorted.filter((i) => !i.collectionId || !lib.collections.some((c) => c._id === i.collectionId)) },
  ];

  return (
    <div className="flex flex-col gap-7">
      {lib.myPending.length > 0 && (
        <div className="rounded-2xl border-2 border-black bg-brand-pale-orange px-4 py-3 text-sm font-semibold">
          Waiting for review: {lib.myPending.map((i) => i.title).join(", ")}
        </div>
      )}
      {canCurate && (
        <Button variant="outline" size="sm" className="self-start" onClick={() => setNewCollection(true)}>
          <FolderPlus size={14} /> New collection
        </Button>
      )}
      {sections.map((s) => (
        <section key={s.id ?? "none"}>
          <div className="mb-3 flex items-center gap-2">
            <h3 className="font-display text-2xl tracking-tight">{s.name}</h3>
            <Chip tone="black">{s.items.length}</Chip>
            {canCurate && s.id && (
              <button
                onClick={() => void deleteCollection({ collectionId: s.id as Id<"groupCollections"> })}
                className="grid size-7 place-items-center rounded-full text-black/40 transition-colors hover:bg-red-600 hover:text-white"
                aria-label={`Delete collection ${s.name}`}
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
          {s.items.length === 0 ? (
            <p className="text-sm font-semibold text-black/45">Nothing here yet.</p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {s.items.map((item) => (
                <div
                  key={item._id}
                  data-testid="library-item"
                  className="flex flex-col gap-3 rounded-3xl border-2 border-black p-4"
                  style={{ backgroundColor: tintFor(item._id) }}
                >
                  <div className="flex items-start gap-2">
                    {item.pinned && <Pin size={14} className="mt-1 shrink-0" />}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-display text-xl leading-tight tracking-tight">{item.title}</div>
                      <div className="mt-0.5 text-xs font-semibold text-black/65">
                        {item.kind === "pdf" ? "PDF" : "Notebook"} · {item.pageCount} page{item.pageCount === 1 ? "" : "s"} · by {item.authorName}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link href={`/groups/${groupId}/items/${item._id}`} className={smallAction}>
                      <Eye size={13} /> View
                    </Link>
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
                      className={smallAction}
                    >
                      <GitFork size={13} /> Fork
                    </button>
                    <button onClick={() => setReporting(item._id)} className={iconAction} aria-label="Report" title="Report">
                      <Flag size={13} />
                    </button>
                    {canCurate && (
                      <>
                        <button
                          onClick={() => void setPinned({ itemId: item._id, pinned: !item.pinned })}
                          className={iconAction}
                          aria-label={item.pinned ? "Unpin" : "Pin"}
                          title={item.pinned ? "Unpin" : "Pin"}
                        >
                          {item.pinned ? <PinOff size={13} /> : <Pin size={13} />}
                        </button>
                        {lib.collections.length > 0 && (
                          <select
                            value={item.collectionId ?? ""}
                            onChange={(e) => void setCollection({ itemId: item._id, collectionId: (e.target.value || null) as Id<"groupCollections"> | null })}
                            className={cx(selectClass, "h-8 w-auto max-w-36 bg-white text-xs")}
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
                          className={cx(iconAction, "hover:bg-red-600 hover:text-white")}
                          aria-label="Remove item"
                          title="Remove"
                        >
                          <Trash2 size={13} />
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
  if (!members) return <p className="text-sm font-semibold text-black/50">Loading members…</p>;
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
    } catch (err) {
      toast.error(errText(err));
    }
  };
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <ul className={panel}>
        {members.map((m) => (
          <li key={m.userId} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
            <span className="flex-1 truncate font-semibold">
              {m.name}
              {m.isMe && <span className="font-medium text-black/45"> (you)</span>}
            </span>
            <Chip tone={m.role === "owner" ? "pink" : m.role === "curator" ? "blue" : "yellow"} className="capitalize">
              {m.role}
            </Chip>
            {role === "owner" && !m.isMe && m.role !== "owner" && (
              <>
                <button onClick={() => run(() => setRole({ groupId, userId: m.userId, role: m.role === "curator" ? "member" : "curator" }), "Role updated")} className={smallAction}>
                  {m.role === "curator" ? "Revoke curator" : "Make curator"}
                </button>
                <button onClick={() => confirm(`Make ${m.name} the owner? You'll become a curator.`) && run(() => transfer({ groupId, userId: m.userId }), "Ownership transferred")} className={smallAction}>
                  Make owner
                </button>
              </>
            )}
            {!m.isMe && m.role !== "owner" && (role === "owner" || (role === "curator" && m.role === "member")) && (
              <button onClick={() => confirm(`Remove ${m.name} from the group?`) && run(() => removeMember({ groupId, userId: m.userId }), "Member removed")} className={buttonClass("ghost", "sm", "text-red-600 hover:bg-red-50")}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {role !== "owner" && (
        <Button
          variant="outline"
          size="sm"
          className="self-start text-red-600"
          onClick={() => confirm("Leave this group?") && run(async () => { await leave({ groupId }); router.push("/groups"); }, "You left the group")}
        >
          Leave group
        </Button>
      )}
      {role === "owner" && <p className="text-xs font-semibold text-black/55">To leave, first make another member the owner.</p>}
    </div>
  );
}

function Pending({ groupId }: { groupId: Id<"groups"> }) {
  const pending = useQuery(api.groupItems.listPending, { groupId });
  const joins = useQuery(api.groups.listJoinRequests, { groupId });
  const review = useMutation(api.groupItems.review);
  const respond = useMutation(api.groups.respondToJoin);
  const resolve = useMutation(api.groupItems.resolveReport);
  if (!pending || !joins) return <p className="text-sm font-semibold text-black/50">Loading…</p>;
  const empty = pending.items.length + joins.length + pending.reports.length === 0;
  const approve = buttonClass("primary", "sm", "bg-emerald-600 hover:bg-emerald-700");
  const reject = buttonClass("outline", "sm", "text-red-600");
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      {empty && (
        <div className="rounded-3xl border-2 border-dashed border-black/40 bg-white/40 p-8 text-center text-sm font-semibold text-black/60">
          Nothing waiting for review.
        </div>
      )}
      {pending.items.length > 0 && (
        <section>
          <h3 className={subHeading}>Submissions</h3>
          <ul className={panel}>
            {pending.items.map((i) => (
              <li key={i._id} data-testid="pending-item" className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {i.title} <span className="font-medium text-black/50">· {i.pageCount} pages · by {i.authorName}</span>
                </span>
                <Link href={`/groups/${groupId}/items/${i._id}`} className={smallAction}>Preview</Link>
                <button onClick={() => void review({ itemId: i._id, approve: true })} className={approve}>Approve</button>
                <button onClick={() => void review({ itemId: i._id, approve: false })} className={reject}>Reject</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {joins.length > 0 && (
        <section>
          <h3 className={subHeading}>Join requests</h3>
          <ul className={panel}>
            {joins.map((j) => (
              <li key={j.userId} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
                <span className="flex-1 truncate font-semibold">{j.name}</span>
                <button onClick={() => void respond({ groupId, userId: j.userId, approve: true })} className={approve}>Approve</button>
                <button onClick={() => void respond({ groupId, userId: j.userId, approve: false })} className={reject}>Decline</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {pending.reports.length > 0 && (
        <section>
          <h3 className={subHeading}>Reports</h3>
          <ul className={panel}>
            {pending.reports.map((r) => (
              <li key={r._id} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{r.itemTitle}</span>
                  <span className="font-medium text-black/55"> · {r.reason} · by {r.reportedBy}</span>
                  {r.details && <span className="block truncate text-xs font-medium text-black/55">{r.details}</span>}
                </span>
                <Link href={`/groups/${groupId}/items/${r.itemId}`} className={smallAction}>View</Link>
                <button onClick={() => void resolve({ reportId: r._id, removeItem: false })} className={smallAction}>Dismiss</button>
                <button onClick={() => void resolve({ reportId: r._id, removeItem: true })} className={buttonClass("danger", "sm")}>Remove item</button>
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
    <div className="flex max-w-lg flex-col gap-6">
      <form
        className="flex flex-col gap-3 rounded-3xl border-2 border-black bg-white p-5"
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
        <h3 className="font-display text-2xl tracking-tight">Group settings</h3>
        <input name="name" defaultValue={group.name} className={inputClass} aria-label="Group name" />
        <textarea name="description" defaultValue={group.description} rows={2} className={textareaClass} aria-label="Description" />
        <select name="visibility" defaultValue={group.visibility} className={selectClass} aria-label="Visibility">
          <option value="public">Public</option>
          <option value="private">Private</option>
        </select>
        <select name="joinMode" defaultValue={group.joinMode} className={selectClass} aria-label="Join mode">
          <option value="open">Open</option>
          <option value="approval">Approval required</option>
          <option value="invite">Invite-only</option>
        </select>
        <Button type="submit" variant="accent" className="mt-1 self-start">Save</Button>
      </form>
      <section className="flex flex-col gap-2 rounded-3xl border-2 border-black bg-brand-pale-yellow p-5">
        <h3 className="font-display text-2xl tracking-tight">Invite link</h3>
        <div className="flex items-center gap-2">
          <code className="flex-1 truncate rounded-full bg-white px-3 py-2 text-xs font-semibold" data-testid="invite-link">{link}</code>
          <button onClick={() => void navigator.clipboard.writeText(link).then(() => toast.success("Copied"))} className={iconAction} aria-label="Copy invite link"><Copy size={14} /></button>
          <button onClick={() => void regenerate({ groupId: group._id })} className={iconAction} aria-label="New invite link" title="Make a new link (the old one stops working)"><RefreshCw size={14} /></button>
        </div>
        <p className="text-xs font-semibold text-black/65">Code: {group.inviteCode}. Anyone with the link joins directly.</p>
      </section>
      <section className="flex flex-col items-start gap-2 rounded-3xl border-2 border-red-600 bg-white p-5">
        <h3 className="font-display text-2xl tracking-tight text-red-600">Danger zone</h3>
        <Button
          variant="danger"
          size="sm"
          onClick={async () => {
            if (!confirm(`Delete "${group.name}" and its library? Members' forks are kept.`)) return;
            await del({ groupId: group._id });
            router.push("/groups");
          }}
        >
          Delete group
        </Button>
      </section>
    </div>
  );
}

function Group({ groupId }: { groupId: Id<"groups"> }) {
  const group = useQuery(api.groups.get, { groupId });
  const lib = useQuery(api.groupItems.listLibrary, group ? { groupId } : "skip");
  const [tab, setTab] = useState<Tab>("library");
  if (group === undefined) return <Loading label="Loading group…" />;
  const role = group.myRole;
  const tabs: [Tab, string][] = [
    ["library", "Library"],
    ["members", "Members"],
    ...(role !== "member" ? ([["pending", `Pending${group.pendingCount ? ` (${group.pendingCount})` : ""}`]] as [Tab, string][]) : []),
    ...(role === "owner" ? ([["settings", "Settings"]] as [Tab, string][]) : []),
  ];
  return (
    <div className="min-h-screen bg-brand-paper">
      <header className="sticky top-0 z-10 border-b-2 border-black bg-brand-yellow">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link
            href="/groups"
            className="grid size-9 shrink-0 place-items-center rounded-full transition-colors hover:bg-black/10"
            aria-label="Back to groups"
          >
            <ArrowLeft size={18} />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-2xl leading-tight tracking-tight">{group.name}</h1>
            <p className="flex items-center gap-1 text-xs font-bold text-black/65">
              <Users size={12} /> {group.memberCount} · you are {role === "owner" ? "the owner" : `a ${role}`}
            </p>
          </div>
          <div className="hidden sm:block">
            <AppLogo compact />
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1.5 overflow-x-auto px-4 pb-3 sm:px-6" role="tablist">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cx(
                "h-8 shrink-0 rounded-full px-4 text-[13px] font-semibold transition-colors",
                tab === key ? "bg-black text-white" : "text-black hover:bg-black/10",
              )}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {tab === "library" && (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_380px]">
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
