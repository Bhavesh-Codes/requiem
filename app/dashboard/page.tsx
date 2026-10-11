"use client";

import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { useRouter } from "next/navigation";
import { useAuthActions } from "@convex-dev/auth/react";
import { AuthGate } from "@/components/AuthGate";
import { PromptDialog } from "@/components/PromptDialog";
import { AppLogo, Button, ConfirmDialog, Chip, buttonClass, cx } from "@/components/ui/kit";
import { toast } from "sonner";
import { Plus, Search, Trash2, Pencil, LogOut, FileText, BookOpen, Video } from "lucide-react";
import Link from "next/link";

// Card tints, picked from the project id so a card keeps its colour when renamed.
const TINTS = ["#c2b4eb", "#a4f6f8", "#faed8f", "#feb6fa", "#fbbe63", "#b8f5b1"];
function tintFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

function Dashboard() {
  const router = useRouter();
  const { signOut } = useAuthActions();
  const projects = useQuery(api.projects.list);
  const createProject = useMutation(api.projects.create);
  const renameProject = useMutation(api.projects.rename);
  const removeProject = useMutation(api.projects.remove);
  const [search, setSearch] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<Id<"projects"> | null>(null);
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
    <div className="min-h-screen bg-brand-paper">
      <header className="sticky top-0 z-10 border-b-2 border-black bg-brand-yellow">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <AppLogo />
          <div className="relative mx-auto hidden w-full max-w-md flex-1 sm:block">
            <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-black/50" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects…"
              aria-label="Search projects"
              className="h-10 w-full rounded-full border-2 border-transparent bg-white/70 pl-10 pr-4 text-sm font-semibold outline-none transition-colors placeholder:font-medium placeholder:text-black/45 hover:bg-white focus:border-black focus:bg-white"
            />
          </div>
          <div className="ml-auto flex items-center gap-2 sm:ml-0">
            <Link href="/groups" className={buttonClass("soft", "md")} title="Study Groups & Video Calls">
              <Video size={15} className="text-brand-magenta" /> <span className="hidden sm:inline">Groups &amp; Calls</span>
            </Link>
            <Button variant="accent" onClick={() => setCreating(true)}>
              <Plus size={16} /> <span className="hidden sm:inline">New project</span>
            </Button>
            <Button variant="ghost" size="icon" onClick={() => void signOut()} title="Sign out" aria-label="Sign out">
              <LogOut size={17} />
            </Button>
          </div>
        </div>
        {/* search on its own row for phones */}
        <div className="px-4 pb-3 sm:hidden">
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-black/50" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects…"
              aria-label="Search projects"
              className="h-10 w-full rounded-full border-2 border-transparent bg-white/70 pl-10 pr-4 text-sm font-semibold outline-none placeholder:text-black/45 focus:border-black focus:bg-white"
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="mb-6 flex items-center gap-3">
          <h1 className="font-display text-4xl tracking-tight sm:text-5xl">Your projects</h1>
          {projects && <Chip tone="black">{projects.length}</Chip>}
        </div>

        {projects === undefined ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="h-64 animate-pulse rounded-3xl border-2 border-black/10 bg-black/[0.04]" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="mx-auto mt-10 flex max-w-md flex-col items-center gap-4 rounded-3xl border-2 border-black bg-brand-pale-yellow px-8 py-12 text-center shadow-pop">
            <BookOpen size={40} strokeWidth={1.8} />
            <h2 className="font-display text-3xl tracking-tight">No projects yet</h2>
            <p className="text-sm font-medium text-black/70">
              Create a project for a subject, then fill it with pages of handwritten or typed notes.
            </p>
            <Button variant="accent" size="lg" onClick={() => setCreating(true)}>
              <Plus size={17} /> New project
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {!search && (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="flex min-h-64 flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-black/40 bg-white/40 text-black/70 transition-colors hover:border-black hover:bg-white hover:text-black"
              >
                <span className="grid size-12 place-items-center rounded-full bg-black text-white">
                  <Plus size={22} />
                </span>
                <span className="font-display text-xl tracking-tight">New project</span>
              </button>
            )}
            {filtered.map((p) => (
              <article
                key={p._id}
                className="group relative cursor-pointer rounded-3xl border-2 border-black p-3 transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-[4px_6px_0_#000]"
                style={{ backgroundColor: tintFor(p._id) }}
                onClick={() => router.push(`/project/${p._id}`)}
              >
                <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-black/10 bg-white">
                  {p.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.thumbnailUrl} alt="" className="h-full w-full object-cover object-top" />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[repeating-linear-gradient(#fffdf4_0_26px,#d0dcf6_26px_27px)] text-black/30">
                      <FileText size={30} />
                      <span className="text-xs font-semibold">Blank so far</span>
                    </div>
                  )}
                  <div
                    className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => setRenaming({ id: p._id, title: p.title })}
                      className="grid size-8 place-items-center rounded-full border-2 border-black bg-white transition-colors hover:bg-brand-pale-yellow"
                      title="Rename"
                      aria-label={`Rename ${p.title}`}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      onClick={() => setConfirmDelete(p._id)}
                      className="grid size-8 place-items-center rounded-full border-2 border-black bg-white transition-colors hover:bg-red-600 hover:text-white"
                      title="Delete"
                      aria-label={`Delete ${p.title}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                <div className="px-1.5 pb-1 pt-3">
                  <h2 className="truncate font-display text-2xl leading-tight tracking-tight">{p.title}</h2>
                  <p className={cx("mt-1 text-[13px] font-semibold text-black/65")}>
                    {p.pageCount} page{p.pageCount === 1 ? "" : "s"} · edited {new Date(p.updatedAt).toLocaleDateString()}
                  </p>
                </div>
              </article>
            ))}
            {filtered.length === 0 && (
              <p className="col-span-full py-16 text-center text-sm font-semibold text-black/50">
                No projects match your search.
              </p>
            )}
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
        <ConfirmDialog
          title="Delete project?"
          message="This deletes every page in it. This cannot be undone."
          onCancel={() => setConfirmDelete(null)}
          onConfirm={async () => {
            const id = confirmDelete;
            setConfirmDelete(null);
            await removeProject({ projectId: id });
            toast.success("Project deleted");
          }}
        />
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
