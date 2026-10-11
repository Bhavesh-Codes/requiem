"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { AuthGate } from "@/components/AuthGate";
import {
  AppLogo,
  Button,
  Chip,
  Dialog,
  buttonClass,
  cx,
  inputClass,
  selectClass,
  textareaClass,
} from "@/components/ui/kit";
import { ArrowLeft, Plus, Users, Search, KeyRound, Globe, Lock, Video } from "lucide-react";
import { toast } from "sonner";

// Card tints, picked from the group id so a card keeps its colour when renamed.
const TINTS = ["#c2b4eb", "#a4f6f8", "#faed8f", "#feb6fa", "#fbbe63", "#b8f5b1"];
function tintFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

const labelClass = "flex flex-col gap-1.5 text-xs font-bold uppercase tracking-wide text-black/60";

function CreateGroupDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const create = useMutation(api.groups.create);
  const [busy, setBusy] = useState(false);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    try {
      const id = await create({
        name: String(f.get("name") ?? ""),
        description: String(f.get("description") ?? ""),
        visibility: f.get("visibility") as "public" | "private",
      });
      router.push(`/groups/${id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't create the group");
      setBusy(false);
    }
  }
  return (
    <Dialog title="Create a group" onClose={onClose} width="max-w-md">
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <input
          name="name"
          required
          autoFocus
          placeholder="Group name (e.g. DBMS Study Circle)"
          className={inputClass}
        />
        <textarea name="description" rows={2} placeholder="What is this group for?" className={textareaClass} />
        <label className={labelClass}>
          Visibility
          <select name="visibility" defaultValue="public" className={selectClass}>
            <option value="public">Public: anyone can join instantly</option>
            <option value="private">Private: people ask to join and an admin approves</option>
          </select>
        </label>
        <p className="text-xs font-semibold text-black/55">
          Either way, your invite link lets people in directly. You can change this later.
        </p>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="accent" disabled={busy}>
            Create
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="font-display text-3xl tracking-tight">{children}</h2>;
}

function Groups() {
  const router = useRouter();
  const mine = useQuery(api.groups.listMine);
  const [search, setSearch] = useState("");
  const discover = useQuery(api.groups.discover, { search });
  const join = useMutation(api.groups.join);
  const joinWithCode = useMutation(api.groups.joinWithCode);
  const cancelRequest = useMutation(api.groups.cancelJoinRequest);
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState("");

  return (
    <div className="min-h-screen bg-brand-paper">
      <header className="sticky top-0 z-10 border-b-2 border-black bg-brand-yellow">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link
            href="/dashboard"
            className="grid size-9 place-items-center rounded-full transition-colors hover:bg-black/10"
            aria-label="Back to notebooks"
          >
            <ArrowLeft size={18} />
          </Link>
          <AppLogo compact />
          <h1 className="ml-1 hidden font-display text-2xl tracking-tight sm:block">/ Groups</h1>
          <Button variant="accent" className="ml-auto" onClick={() => setCreating(true)}>
            <Plus size={16} /> <span className="hidden sm:inline">New group</span>
            <span className="sm:hidden">New</span>
          </Button>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-12 px-4 py-8 sm:px-6 sm:py-10">
        <section>
          <div className="mb-5 flex items-center gap-3">
            <SectionTitle>My groups</SectionTitle>
            {mine && <Chip tone="black">{mine.length}</Chip>}
          </div>
          {mine === undefined ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }, (_, i) => (
                <div key={i} className="h-32 animate-pulse rounded-3xl border-2 border-black/10 bg-black/[0.04]" />
              ))}
            </div>
          ) : mine.length === 0 ? (
            <div className="flex flex-col items-start gap-3 rounded-3xl border-2 border-dashed border-black/40 bg-white/40 p-6">
              <p className="text-sm font-semibold text-black/70">
                You&apos;re not in any groups yet. Create one, or join one below.
              </p>
              <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
                <Plus size={14} /> Create a group
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {mine.map((g) => (
                <button
                  key={g._id}
                  disabled={g.status !== "active"}
                  onClick={() => router.push(`/groups/${g._id}`)}
                  className="flex flex-col rounded-3xl border-2 border-black p-4 text-left transition-[transform,box-shadow] duration-150 enabled:hover:-translate-y-0.5 enabled:hover:shadow-[4px_6px_0_#000] disabled:opacity-60"
                  style={{ backgroundColor: tintFor(g._id) }}
                >
                  <div className="flex w-full items-center gap-2">
                    <span className="flex-1 truncate font-display text-2xl leading-tight tracking-tight">
                      {g.name}
                    </span>
                    <Chip tone={g.status === "pending" ? "orange" : "black"} className="capitalize">
                      {g.status === "pending" ? "requested" : g.role}
                    </Chip>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-[13px] font-medium text-black/70">
                    {g.description || "No description"}
                  </p>
                  <div className="mt-3 flex items-center justify-between text-xs font-bold text-black/65">
                    <span className="flex items-center gap-1">
                      <Users size={13} /> {g.memberCount}
                    </span>
                    <span className="flex items-center gap-1 rounded-full bg-white/70 px-2 py-0.5 text-black">
                      <Video size={12} className="text-brand-magenta" /> Video Call
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <div className="flex-1">
              <SectionTitle>Discover</SectionTitle>
            </div>
            <form
              className="flex items-center gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const id = await joinWithCode({ inviteCode: code });
                  router.push(`/groups/${id}`);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Invalid code");
                }
              }}
            >
              <div className="relative">
                <KeyRound
                  size={14}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-black/45"
                />
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Invite code"
                  aria-label="Invite code"
                  className={cx(inputClass, "w-40 pl-9 uppercase")}
                />
              </div>
              <button className={buttonClass("primary", "md")} disabled={!code.trim()}>
                Join
              </button>
            </form>
            <div className="relative">
              <Search
                size={14}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-black/45"
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search groups"
                aria-label="Search groups"
                className={cx(inputClass, "w-56 pl-9")}
              />
            </div>
          </div>
          {discover === undefined ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }, (_, i) => (
                <div key={i} className="h-36 animate-pulse rounded-3xl border-2 border-black/10 bg-black/[0.04]" />
              ))}
            </div>
          ) : discover.length === 0 ? (
            <p className="py-8 text-sm font-semibold text-black/50">No groups found.</p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {discover.map((g) => (
                <div key={g._id} data-testid="discover-group" className="flex flex-col rounded-3xl border-2 border-black bg-white p-4">
                  <div className="flex items-center gap-2">
                    <span className="flex-1 truncate font-display text-2xl leading-tight tracking-tight">{g.name}</span>
                    <Chip tone={g.visibility === "public" ? "green" : "pink"}>
                      {g.visibility === "public" ? <Globe size={11} /> : <Lock size={11} />}
                      {g.visibility === "public" ? "Public" : "Private"}
                    </Chip>
                  </div>
                  <p className="mt-1.5 line-clamp-2 flex-1 text-[13px] font-medium text-black/65">
                    {g.description || "No description"}
                  </p>
                  <div className="mt-4 flex items-center gap-2">
                    <span className="flex flex-1 items-center gap-1 text-xs font-bold text-black/60">
                      <Users size={13} /> {g.memberCount}
                    </span>
                    {g.myStatus === "active" ? (
                      <Button variant="outline" size="sm" onClick={() => router.push(`/groups/${g._id}`)}>
                        Open
                      </Button>
                    ) : g.myStatus === "pending" ? (
                      <span className="flex items-center gap-2">
                        <Chip tone="orange">Request sent</Chip>
                        <button
                          onClick={() => void cancelRequest({ groupId: g._id })}
                          className="text-xs font-semibold text-black/60 underline hover:text-black"
                        >
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        onClick={async () => {
                          try {
                            const status = await join({ groupId: g._id });
                            if (status === "active") router.push(`/groups/${g._id}`);
                            else toast.success("Request sent. An admin of the group will review it.");
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Couldn't join");
                          }
                        }}
                      >
                        {g.visibility === "public" ? "Join" : "Request to join"}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
      {creating && <CreateGroupDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

export default function GroupsPage() {
  return (
    <AuthGate>
      <Groups />
    </AuthGate>
  );
}
