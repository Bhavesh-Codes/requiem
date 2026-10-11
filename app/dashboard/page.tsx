"use client";

import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { useRouter } from "next/navigation";
import { useAuthActions } from "@convex-dev/auth/react";
import { AuthGate } from "@/components/AuthGate";
import { PromptDialog } from "@/components/PromptDialog";
import { toast } from "sonner";
import {
  Plus,
  Search,
  Trash2,
  Pencil,
  LogOut,
  FileText,
  Users,
} from "lucide-react";
import Link from "next/link";

function Dashboard() {
  const router = useRouter();
  const { signOut } = useAuthActions();
  const projects = useQuery(api.projects.list);
  const createProject = useMutation(api.projects.create);
  const renameProject = useMutation(api.projects.rename);
  const removeProject = useMutation(api.projects.remove);
  const [search, setSearch] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<Id<"projects"> | null>(
    null,
  );
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<{
    id: Id<"projects">;
    title: string;
  } | null>(null);

  const filtered = (projects ?? []).filter((p) =>
    p.title.toLowerCase().includes(search.toLowerCase()),
  );

  async function onCreate(title: string) {
    setCreating(false);
    const id = await createProject({ title });
    router.push(`/project/${id}`);
  }

  async function onRename(title: string) {
    if (!renaming) return;
    const { id, title: current } = renaming;
    setRenaming(null);
    if (title === current) return;
    await renameProject({ projectId: id, title });
  }

  return (
    <div className="min-h-screen bg-zinc-50">
      <header className="sticky top-0 z-10 bg-white border-b border-zinc-200 px-6 py-3 flex items-center gap-4">
        <h1 className="text-lg font-semibold text-zinc-900">Kitaabi</h1>
        <div className="flex-1 max-w-md relative">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects…"
            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-9 pr-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
          />
        </div>
        <Link
          href="/groups"
          className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm hover:bg-zinc-50"
        >
          <Users size={15} /> Groups
        </Link>
        <button
          onClick={() => setCreating(true)}
          className="flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm text-white hover:bg-zinc-700"
        >
          <Plus size={15} /> New project
        </button>
        <button
          onClick={() => void signOut()}
          title="Sign out"
          className="text-zinc-400 hover:text-zinc-900"
        >
          <LogOut size={17} />
        </button>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        {projects === undefined ? (
          <p className="text-zinc-400">Loading projects…</p>
        ) : filtered.length === 0 ? (
          <div className="text-center py-24 text-zinc-400">
            <FileText size={40} className="mx-auto mb-3 opacity-40" />
            {projects.length === 0
              ? "No projects yet. Create one to start taking notes."
              : "No projects match your search."}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((p) => (
              <div
                key={p._id}
                className="group rounded-xl border border-zinc-200 bg-white overflow-hidden hover:shadow-md transition-shadow cursor-pointer"
                onClick={() => router.push(`/project/${p._id}`)}
              >
                <div className="h-36 bg-zinc-100 flex items-center justify-center overflow-hidden">
                  {p.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={p.thumbnailUrl}
                      alt=""
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <FileText size={28} className="text-zinc-300" />
                  )}
                </div>
                <div className="p-4 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="font-medium text-zinc-900 truncate">
                      {p.title}
                    </h2>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {p.pageCount} page{p.pageCount === 1 ? "" : "s"} · edited{" "}
                      {new Date(p.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div
                    className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => setRenaming({ id: p._id, title: p.title })}
                      className="p-1.5 rounded hover:bg-zinc-100 text-zinc-500"
                      title="Rename"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      onClick={() => setConfirmDelete(p._id)}
                      className="p-1.5 rounded hover:bg-red-50 text-zinc-500 hover:text-red-600"
                      title="Delete"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {creating && (
        <PromptDialog
          title="New project"
          placeholder="e.g. DBMS Unit 3"
          confirmLabel="Create"
          onConfirm={(t) => void onCreate(t)}
          onCancel={() => setCreating(false)}
        />
      )}
      {renaming && (
        <PromptDialog
          title="Rename project"
          initialValue={renaming.title}
          onConfirm={(t) => void onRename(t)}
          onCancel={() => setRenaming(null)}
        />
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-6 max-w-sm w-full shadow-lg">
            <h3 className="font-semibold text-zinc-900">Delete project?</h3>
            <p className="text-sm text-zinc-500 mt-1">
              This deletes every page in it. This cannot be undone.
            </p>
            <div className="flex justify-end gap-2 mt-5">
              <button
                onClick={() => setConfirmDelete(null)}
                className="rounded-lg px-3 py-1.5 text-sm border border-zinc-200 hover:bg-zinc-50"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  await removeProject({ projectId: confirmDelete });
                  setConfirmDelete(null);
                  toast.success("Project deleted");
                }}
                className="rounded-lg px-3 py-1.5 text-sm bg-red-600 text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AuthGate>
      <Dashboard />
    </AuthGate>
  );
}
