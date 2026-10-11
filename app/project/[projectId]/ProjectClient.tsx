"use client";

import { use, useCallback, useEffect, useState } from "react";
import { useConvex, useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AuthGate } from "@/components/AuthGate";
import { PageSidebar } from "@/components/pages/PageSidebar";
import { PageEditor, SaveStatus } from "@/components/canvas/PageEditor";
import { exportProjectPdf } from "@/lib/export/pdf";
import { upgradePageData } from "@/lib/types";
import { toast } from "sonner";
import {
  ArrowLeft,
  FileDown,
  Check,
  Loader2,
  CircleAlert,
  Sparkles,
  Share2,
  Video,
} from "lucide-react";
import { AppLogo, Button, buttonClass, cx, Loading } from "@/components/ui/kit";
import { ShareToGroupDialog } from "@/components/groups/ShareToGroupDialog";
import { AIPanel } from "@/components/ai/AIPanel";
import { ImportPdfButton } from "@/components/pdf/ImportPdfButton";

function SaveIndicator({ status }: { status: SaveStatus }) {
  const pill = "hidden items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold sm:flex";
  if (status === "saving" || status === "unsaved") {
    return (
      <span className={cx(pill, "bg-white/70 text-black/70")} role="status">
        <Loader2 size={12} className="animate-spin" /> Saving…
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className={cx(pill, "bg-red-600 text-white")} role="status">
        <CircleAlert size={12} /> Save failed
      </span>
    );
  }
  return (
    <span className={cx(pill, "bg-white/70 text-black/70")} role="status">
      <Check size={12} /> Saved
    </span>
  );
}

function ProjectEditor({
  projectId,
  initialPageId,
}: {
  projectId: Id<"projects">;
  initialPageId: Id<"pages"> | null;
}) {
  const convex = useConvex();
  const project = useQuery(api.projects.get, { projectId });
  const pages = useQuery(api.pages.listForProject, { projectId });
  const renameProject = useMutation(api.projects.rename);
  const [selectedPageId, setCurrentPageId] = useState<Id<"pages"> | null>(initialPageId);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [exporting, setExporting] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [sharing, setSharing] = useState(false);

  // Default to the first page; recover if the selected page was deleted.
  const currentPageId =
    pages && pages.some((p) => p._id === selectedPageId)
      ? selectedPageId
      : (pages?.[0]?._id ?? null);

  // PageUp / PageDown to switch pages
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!pages || !currentPageId) return;
      if (e.key !== "PageUp" && e.key !== "PageDown") return;
      e.preventDefault();
      const idx = pages.findIndex((p) => p._id === currentPageId);
      const nextIdx = e.key === "PageUp" ? idx - 1 : idx + 1;
      if (nextIdx >= 0 && nextIdx < pages.length) {
        setCurrentPageId(pages[nextIdx]._id);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pages, currentPageId]);

  const onStatus = useCallback((s: SaveStatus) => setStatus(s), []);

  async function onExport() {
    if (!project) return;
    setExporting(true);
    const toastId = toast.loading("Preparing PDF…");
    try {
      const contents = await convex.query(api.pages.listContent, { projectId });
      const pagesToExport = await Promise.all(
        contents.map(async (c) => ({
          meta: c.meta,
          data: upgradePageData(
            c.dataFileUrl ? await (await fetch(c.dataFileUrl)).json() : c.data,
          ),
        })),
      );
      await exportProjectPdf(pagesToExport, project.title, (done, total) =>
        toast.loading(`Rendering page ${done} of ${total}…`, { id: toastId }),
      );
      toast.success("PDF exported", { id: toastId });
    } catch (err) {
      console.error(err);
      toast.error("PDF export failed", { id: toastId });
    } finally {
      setExporting(false);
    }
  }

  if (project === undefined || pages === undefined) {
    return <Loading label="Loading project…" />;
  }

  return (
    <div className="flex h-screen flex-col bg-brand-lilac">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b-2 border-black bg-brand-yellow px-3 sm:px-4">
        <Link
          href="/dashboard"
          className="grid size-9 shrink-0 place-items-center rounded-full bg-white/70 transition-colors hover:bg-white"
          title="Back to projects"
          aria-label="Back to projects"
        >
          <ArrowLeft size={18} />
        </Link>
        <span className="hidden md:block">
          <AppLogo href="/dashboard" compact />
        </span>
        <span className="hidden h-6 w-0.5 rounded bg-black/20 md:block" />
        <input
          key={project.title}
          defaultValue={project.title}
          aria-label="Project title"
          onBlur={(e) => {
            if (e.target.value !== project.title) {
              void renameProject({ projectId, title: e.target.value });
            }
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className="h-9 min-w-0 max-w-[16rem] flex-1 truncate rounded-full border-2 border-transparent bg-transparent px-3 font-display text-lg tracking-tight outline-none transition-colors hover:bg-white/50 focus:border-black focus:bg-white sm:flex-none sm:w-64"
        />
        <SaveIndicator status={status} />
        <div className="flex-1" />
        <Button
          variant={showAI ? "primary" : "soft"}
          onClick={() => setShowAI((s) => !s)}
          aria-pressed={showAI}
        >
          <Sparkles size={15} /> <span className="hidden lg:inline">Ask AI</span>
        </Button>
        <Button variant="soft" onClick={() => setSharing(true)}>
          <Share2 size={15} /> <span className="hidden lg:inline">Share</span>
        </Button>
        <Link
          href="/groups"
          className={cx(buttonClass("soft", "md"), "hidden sm:inline-flex items-center gap-1.5")}
          title="Group Video Calls"
        >
          <Video size={15} className="text-brand-magenta" /> <span className="hidden xl:inline">Group Call</span>
        </Link>
        <ImportPdfButton
          projectId={projectId}
          afterOrder={pages.find((p) => p._id === currentPageId)?.order ?? pages[pages.length - 1]?.order ?? null}
          beforeOrder={(() => {
            const i = pages.findIndex((p) => p._id === currentPageId);
            return i >= 0 ? (pages[i + 1]?.order ?? null) : null;
          })()}
          onImported={setCurrentPageId}
        />
        <button
          onClick={() => void onExport()}
          disabled={exporting}
          className={buttonClass("primary", "md")}
        >
          <FileDown size={15} /> <span className="hidden lg:inline">Export PDF</span>
        </button>
      </header>
      <div className="flex-1 flex min-h-0">
        <PageSidebar
          projectId={projectId}
          pages={pages}
          currentPageId={currentPageId}
          onSelect={setCurrentPageId}
        />
        {currentPageId ? (
          <PageEditor key={currentPageId} pageId={currentPageId} onStatus={onStatus} />
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm font-semibold text-black/50">
            Add a page to start.
          </div>
        )}
        {sharing && (
          <ShareToGroupDialog projectId={projectId} onClose={() => setSharing(false)} />
        )}
        {showAI && (
          <AIPanel
            projectId={projectId}
            currentPageId={currentPageId}
            pages={pages}
            onJumpToPage={setCurrentPageId}
            onClose={() => setShowAI(false)}
          />
        )}
      </div>
    </div>
  );
}

export function ProjectClient({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = use(params);
  // ?page=<pageId> opens a specific page (links from quizzes). Keyed so a new
  // ?page= takes effect even when Next restores this route's previous state.
  const pageParam = useSearchParams().get("page") as Id<"pages"> | null;
  return (
    <AuthGate>
      <ProjectEditor
        key={pageParam ?? "first"}
        projectId={projectId as Id<"projects">}
        initialPageId={pageParam}
      />
    </AuthGate>
  );
}
