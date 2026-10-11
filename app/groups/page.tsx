"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { AuthGate } from "@/components/AuthGate";
import { ArrowLeft, Plus, Users, Search, KeyRound, Globe, Lock } from "lucide-react";
import { toast } from "sonner";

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
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <form onSubmit={onSubmit} className="bg-white rounded-xl p-6 max-w-md w-full shadow-lg flex flex-col gap-3">
        <h3 className="font-semibold text-zinc-900">Create a group</h3>
        <input name="name" required autoFocus placeholder="Group name (e.g. DBMS Study Circle)" className="rounded-lg border border-zinc-300 px-3 py-2 text-sm" />
        <textarea name="description" rows={2} placeholder="What is this group for?" className="rounded-lg border border-zinc-300 px-3 py-2 text-sm resize-none" />
        <label className="text-xs text-zinc-600 flex flex-col gap-1">
          Visibility
          <select name="visibility" defaultValue="public" className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm">
            <option value="public">Public: anyone can join instantly</option>
            <option value="private">Private: people ask to join and an admin approves</option>
          </select>
        </label>
        <p className="text-xs text-zinc-500">
          Either way, your invite link lets people in directly. You can change this later.
        </p>
        <div className="flex justify-end gap-2 mt-2">
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-1.5 text-sm border border-zinc-200 hover:bg-zinc-50">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-lg px-3 py-1.5 text-sm bg-zinc-900 text-white hover:bg-zinc-700 disabled:opacity-50">Create</button>
        </div>
      </form>
    </div>
  );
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
    <div className="min-h-screen bg-zinc-50">
      <header className="sticky top-0 z-10 bg-white border-b border-zinc-200 px-6 py-3 flex items-center gap-4">
        <Link href="/dashboard" className="text-zinc-400 hover:text-zinc-900" aria-label="Back to notebooks"><ArrowLeft size={18} /></Link>
        <h1 className="text-lg font-semibold text-zinc-900 flex-1">Groups</h1>
        <button onClick={() => setCreating(true)} className="flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm text-white hover:bg-zinc-700">
          <Plus size={15} /> New group
        </button>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-8 flex flex-col gap-10">
        <section>
          <h2 className="text-sm font-semibold text-zinc-500 uppercase tracking-wide mb-3">My groups</h2>
          {mine === undefined ? (
            <p className="text-zinc-400 text-sm">Loading…</p>
          ) : mine.length === 0 ? (
            <p className="text-zinc-500 text-sm">You&apos;re not in any groups yet. Create one, or join one below.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {mine.map((g) => (
                <button
                  key={g._id}
                  disabled={g.status !== "active"}
                  onClick={() => router.push(`/groups/${g._id}`)}
                  className="text-left rounded-xl border border-zinc-200 bg-white p-4 hover:shadow-md transition-shadow disabled:opacity-60 disabled:hover:shadow-none"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-zinc-900 truncate flex-1">{g.name}</span>
                    <span className="text-[10px] rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-600 capitalize">
                      {g.status === "pending" ? "requested" : g.role}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 mt-1 line-clamp-2">{g.description || "No description"}</p>
                  <p className="text-xs text-zinc-400 mt-2 flex items-center gap-1"><Users size={12} /> {g.memberCount}</p>
                </button>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="flex items-center gap-3 mb-3 flex-wrap">
            <h2 className="text-sm font-semibold text-zinc-500 uppercase tracking-wide flex-1">Discover</h2>
            <form
              className="flex items-center gap-1"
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
              <KeyRound size={14} className="text-zinc-400" />
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Invite code" className="w-32 rounded-lg border border-zinc-200 px-2 py-1 text-sm uppercase" />
              <button className="rounded-lg border border-zinc-200 px-2 py-1 text-sm hover:bg-zinc-50" disabled={!code.trim()}>Join</button>
            </form>
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search groups" className="rounded-lg border border-zinc-200 pl-8 pr-2 py-1 text-sm" />
            </div>
          </div>
          {discover === undefined ? (
            <p className="text-zinc-400 text-sm">Loading…</p>
          ) : discover.length === 0 ? (
            <p className="text-zinc-500 text-sm">No groups found.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {discover.map((g) => (
                <div key={g._id} data-testid="discover-group" className="rounded-xl border border-zinc-200 bg-white p-4 flex flex-col">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-zinc-900 truncate flex-1">{g.name}</span>
                    <span className="flex items-center gap-1 text-[10px] rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-600">
                      {g.visibility === "public" ? <Globe size={10} /> : <Lock size={10} />}
                      {g.visibility === "public" ? "Public" : "Private"}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 mt-1 line-clamp-2 flex-1">{g.description || "No description"}</p>
                  <div className="flex items-center gap-2 mt-3">
                    <span className="text-xs text-zinc-400 flex items-center gap-1 flex-1"><Users size={12} /> {g.memberCount}</span>
                    {g.myStatus === "active" ? (
                      <button onClick={() => router.push(`/groups/${g._id}`)} className="text-xs rounded-lg border border-zinc-200 px-2 py-1 hover:bg-zinc-50">Open</button>
                    ) : g.myStatus === "pending" ? (
                      <span className="text-xs text-zinc-500 flex items-center gap-2">
                        Request sent
                        <button onClick={() => void cancelRequest({ groupId: g._id })} className="underline hover:text-zinc-800">Cancel</button>
                      </span>
                    ) : (
                      <button
                        onClick={async () => {
                          try {
                            const status = await join({ groupId: g._id });
                            if (status === "active") router.push(`/groups/${g._id}`);
                            else toast.success("Request sent. An admin of the group will review it.");
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Couldn't join");
                          }
                        }}
                        className="text-xs rounded-lg bg-zinc-900 text-white px-2 py-1 hover:bg-zinc-700"
                      >
                        {g.visibility === "public" ? "Join" : "Request to join"}
                      </button>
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
