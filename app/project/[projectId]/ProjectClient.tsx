"use client";

import { use, useCallback, useEffect, useState } from "react";
import { useConvex, useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import Link from "next/link";
import { AuthGate } from "@/components/AuthGate";
import { PageSidebar } from "@/components/pages/PageSidebar";
import { PageEditor, SaveStatus } from "@/components/canvas/PageEditor";
import { exportProjectPdf } from "@/lib/export/pdf";
import { PageData, EMPTY_PAGE } from "@/lib/types";
import { toast } from "sonner";
import {
  ArrowLeft,
  FileDown,
  Check,
  Loader2,
  CircleAlert,
  Sparkles,
} from "lucide-react";
import { AIPanel } from "@/components/ai/AIPanel";

function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status === "saving" || status === "unsaved") {
    return (
      <span className="flex items-center gap-1 text-xs text-zinc-500">
        <Loader2 size={12} className="animate-spin" /> Saving…
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className="flex items-center gap-1 text-xs text-red-600">
        <CircleAlert size={12} /> Save failed
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1 text-xs text-zinc-500">
      <Check size={12} /> Saved
    </span>
  );
}

function ProjectEditor({ projectId }: { projectId: Id<"projects"> }) {
  const convex = useConvex();
  const project = useQuery(api.projects.get, { projectId });
  const pages = useQuery(api.pages.listForProject, { projectId });
  const renameProject = useMutation(api.projects.rename);
  const [selectedPageId, setCurrentPageId] = useState<Id<"pages"> | null>(null);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [exporting, setExporting] = useState(false);
  const [showAI, setShowAI] = useState(false);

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
      const datas: PageData[] = await Promise.all(
        contents.map(async (c) => {
          if (c.dataFileUrl) return (await (await fetch(c.dataFileUrl)).json()) as PageData;
          return (c.data as PageData | null) ?? EMPTY_PAGE;
        }),
      );
      await exportProjectPdf(datas, project.title, (done, total) =>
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
    return (
      <div className="h-screen flex items-center justify-center text-zinc-400">
        Loading project…
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-zinc-50">
      <header className="h-12 shrink-0 border-b border-zinc-200 bg-white px-4 flex items-center gap-3">
        <Link href="/dashboard" className="text-zinc-400 hover:text-zinc-900" title="Back to projects">
          <ArrowLeft size={18} />
        </Link>
        <input
          key={project.title}
          defaultValue={project.title}
          onBlur={(e) => {
            if (e.target.value !== project.title) {
              void renameProject({ projectId, title: e.target.value });
            }
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className="font-medium text-zinc-900 bg-transparent rounded px-1 focus:outline-none focus:ring-2 focus:ring-zinc-900"
        />
        <SaveIndicator status={status} />
        <div className="flex-1" />
        <button
          onClick={() => setShowAI((s) => !s)}
          aria-pressed={showAI}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm border ${
            showAI
              ? "bg-zinc-900 text-white border-zinc-900"
              : "border-zinc-200 hover:bg-zinc-50"
          }`}
        >
          <Sparkles size={15} /> Ask AI
        </button>
        <button
          onClick={() => void onExport()}
          disabled={exporting}
          className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm hover:bg-zinc-50 disabled:opacity-50"
        >
          <FileDown size={15} /> Export PDF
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
          <div className="flex-1 flex items-center justify-center text-zinc-400">
            Add a page to start.
          </div>
        )}
        {showAI && (
          <AIPanel
            projectId={projectId}
            currentPageId={currentPageId}
            pageIds={pages.map((p) => p._id)}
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
  return (
    <AuthGate>
      <ProjectEditor projectId={projectId as Id<"projects">} />
    </AuthGate>
  );
}
