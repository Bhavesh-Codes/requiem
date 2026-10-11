"use client";

import { use, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { AuthGate } from "@/components/AuthGate";
import { GroupChat } from "@/components/groups/GroupChat";
import { AddToLibraryDialog } from "@/components/groups/AddToLibraryDialog";
import { Discussion, ActivityFeed } from "@/components/groups/Discussion";
import { GroupQuizzes } from "@/components/groups/GroupQuizzes";
import { AccessPanel, ROLE_TONE } from "@/components/groups/AccessPanel";
import { PromptDialog } from "@/components/PromptDialog";
import { GroupRole, ROLE_LABEL, can } from "@/convex/lib/groupRoles";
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
  RefreshCw,
  Users,
  Plus,
  Globe,
  Lock,
  Video,
} from "lucide-react";
import { toast } from "sonner";

type Tab = "library" | "discussion" | "call" | "quizzes" | "members" | "review" | "access" | "settings";
type Role = GroupRole;

// Video call: loaded only when someone opens the Call tab (it pulls in LiveKit).
const GroupCall = dynamic(() => import("@/components/groups/call/GroupCall").then((m) => m.GroupCall), {
  ssr: false,
  loading: () => <Loading label="Loading call…" fullscreen={false} />,
});

const KIND_LABEL = { notebook: "Notebook", pdf: "PDF", image: "Photos", document: "Document" } as const;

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
  const [adding, setAdding] = useState(false);
  const canCurate = can(role, "moderate");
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
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="accent" size="sm" onClick={() => setAdding(true)}>
          <Plus size={14} /> Add to library
        </Button>
        {canCurate && (
          <Button variant="outline" size="sm" onClick={() => setNewCollection(true)}>
            <FolderPlus size={14} /> New collection
          </Button>
        )}
      </div>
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
                        {KIND_LABEL[item.kind]} · {item.pageCount} page{item.pageCount === 1 ? "" : "s"} · by {item.authorName}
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
      {role === "member" && (
        <div className="flex flex-wrap items-center gap-3 rounded-3xl border-2 border-black bg-brand-pale-blue px-4 py-3 text-sm font-semibold">
          {curatorRequest ? (
            <>
              <span className="flex-1">You asked to become a curator. An admin will look at it.</span>
              <Button variant="outline" size="sm" onClick={() => void run(() => cancelRequest({ groupId }), "Request withdrawn")}>
                Withdraw
              </Button>
            </>
          ) : (
            <>
              <span className="flex-1">Curators add material without waiting for review and help organise the library.</span>
              <Button variant="primary" size="sm" onClick={() => setAsking(true)}>
                Request curator role
              </Button>
            </>
          )}
        </div>
      )}
      <ul className={panel}>
        {members.map((m) => (
          <li key={m.userId} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
            <span className="flex-1 truncate font-semibold">
              {m.name}
              {m.isMe && <span className="font-medium text-black/45"> (you)</span>}
            </span>
            <Chip tone={ROLE_TONE[m.role]}>{ROLE_LABEL[m.role]}</Chip>
          </li>
        ))}
      </ul>
      {can(role, "manageMembers") && (
        <p className="text-xs font-semibold text-black/55">Change roles and handle requests on the Roles &amp; access tab.</p>
      )}
      {role !== "owner" ? (
        <Button
          variant="outline"
          size="sm"
          className="self-start text-red-600"
          onClick={() => confirm("Leave this group?") && run(async () => { await leave({ groupId }); router.push("/groups"); }, "You left the group")}
        >
          Leave group
        </Button>
      ) : (
        <p className="text-xs font-semibold text-black/55">To leave, first make another member the owner.</p>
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

// Curators+: members' submissions and reports.
function Review({ groupId }: { groupId: Id<"groups"> }) {
  const pending = useQuery(api.groupItems.listPending, { groupId });
  const review = useMutation(api.groupItems.review);
  const resolve = useMutation(api.groupItems.resolveReport);
  if (!pending) return <p className="text-sm font-semibold text-black/50">Loading…</p>;
  const empty = pending.items.length + pending.reports.length === 0;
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

function Settings({ group }: { group: { _id: Id<"groups">; name: string; description: string; visibility: "public" | "private" } }) {
  const router = useRouter();
  const update = useMutation(api.groups.updateSettings);
  const regenerate = useMutation(api.groups.regenerateInvite);
  const del = useMutation(api.groups.deleteGroup);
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
          <option value="public">Public: anyone can join instantly</option>
          <option value="private">Private: joining needs an admin&apos;s approval</option>
        </select>
        <p className="text-xs font-semibold text-black/55">Making a private group public lets in everyone who is waiting.</p>
        <Button type="submit" variant="accent" className="mt-1 self-start">Save</Button>
      </form>
      <section className="flex flex-col items-start gap-2 rounded-3xl border-2 border-black bg-brand-pale-yellow p-5">
        <h3 className="font-display text-2xl tracking-tight">Invite link</h3>
        <p className="text-xs font-semibold text-black/65">
          The link is on the Roles &amp; access tab. Resetting it stops the old link from working.
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void regenerate({ groupId: group._id }).then(() => toast.success("New invite link created"))}
        >
          <RefreshCw size={13} /> Reset invite link
        </Button>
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
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") as Tab | null;
  const [tab, setTab] = useState<Tab>(initialTab === "call" ? "call" : "library");
  // the call stays mounted once opened, so switching tabs doesn't drop it
  const [callOpened, setCallOpened] = useState(initialTab === "call");
  const [inCall, setInCall] = useState(false);

  if (group === undefined) return <Loading label="Loading group…" />;
  const role = group.myRole;
  const items = lib?.items ?? [];
  const count = (n: number) => (n ? ` (${n})` : "");
  const tabs: [Tab, string][] = [
    ["library", "Library"],
    ["discussion", "Discussion"],
    ["call", inCall ? "Call · live" : "Video Call"],
    ["quizzes", "Quizzes"],
    ["members", "Members"],
    ...(can(role, "moderate") ? ([["review", `Review${count(group.reviewCount)}`]] as [Tab, string][]) : []),
    ...(can(role, "manageMembers") ? ([["access", `Roles & access${count(group.requestCount)}`]] as [Tab, string][]) : []),
    ...(can(role, "settings") ? ([["settings", "Settings"]] as [Tab, string][]) : []),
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
              {group.visibility === "public" ? <Globe size={12} /> : <Lock size={12} />}
              {group.visibility === "public" ? "Public" : "Private"} · <Users size={12} /> {group.memberCount} · you are{" "}
              {role === "owner" ? "the owner" : role === "admin" ? "an admin" : `a ${role}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant={tab === "call" ? "accent" : "outline"}
              size="sm"
              onClick={() => {
                setTab("call");
                setCallOpened(true);
              }}
              className="flex shrink-0 items-center gap-1.5 font-bold"
            >
              <Video size={14} className={cx(inCall && "animate-pulse text-brand-magenta")} />
              <span>{inCall ? "Live Call" : "Video Call"}</span>
            </Button>
            <div className="hidden sm:block">
              <AppLogo compact />
            </div>
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1.5 overflow-x-auto px-4 pb-3 sm:px-6" role="tablist">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => {
                setTab(key);
                if (key === "call") setCallOpened(true);
              }}
              className={cx(
                "h-8 shrink-0 rounded-full px-4 text-[13px] font-semibold transition-colors",
                tab === key ? "bg-black text-white" : "text-black hover:bg-black/10",
              )}
            >
              {key === "call" && <Video size={13} className={cx("mr-1.5 inline", inCall && "text-brand-magenta")} />}
              {label}
            </button>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {tab === "library" && (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_380px]">
            <Library groupId={groupId} role={role} />
            <GroupChat groupId={groupId} items={items} />
          </div>
        )}
        {tab === "discussion" && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between rounded-2xl border-2 border-black bg-brand-pale-yellow px-4 py-3 shadow-sm">
              <div className="flex items-center gap-2">
                <Video size={18} className="text-brand-magenta" />
                <span className="text-sm font-bold text-black">
                  Group Study Call — Jump on video, share screen and talk live.
                </span>
              </div>
              <Button
                variant="accent"
                size="sm"
                onClick={() => {
                  setTab("call");
                  setCallOpened(true);
                }}
              >
                Join Video Call
              </Button>
            </div>
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_320px]">
              <Discussion groupId={groupId} items={items} />
              <ActivityFeed groupId={groupId} />
            </div>
          </div>
        )}
        {callOpened && (
          <div className={tab === "call" ? "" : "hidden"}>
            <GroupCall groupId={groupId} groupName={group.name} onActiveChange={setInCall} />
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
