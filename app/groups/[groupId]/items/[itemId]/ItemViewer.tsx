"use client";

import { use, useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { AuthGate } from "@/components/AuthGate";
import { CanvasBoard } from "@/components/canvas/CanvasBoard";
import { PageData, PageMeta, upgradePageData } from "@/lib/types";
import { useEditorStore } from "@/stores/editorStore";
import { ArrowLeft, GitFork, ZoomIn, ZoomOut } from "lucide-react";
import { toast } from "sonner";

type ViewerPage = {
  _id: Id<"pages">;
  title: string;
  meta: PageMeta;
  data: unknown;
  dataFileUrl: string | null;
};

function ReadOnlyPage({ page }: { page: ViewerPage }) {
  const [data, setData] = useState<PageData | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const raw = page.dataFileUrl ? await (await fetch(page.dataFileUrl)).json() : page.data;
      if (!cancelled) setData(upgradePageData(raw));
    })();
    return () => {
      cancelled = true;
    };
  }, [page]);
  if (!data) return <div className="flex-1 flex items-center justify-center text-zinc-400 bg-zinc-100">Loading page…</div>;
  return <CanvasBoard data={data} meta={page.meta} onCommit={() => {}} readOnly />;
}

// Read-only view of a group item's snapshot, with Fork.
function Viewer({ groupId, itemId }: { groupId: Id<"groups">; itemId: Id<"groupItems"> }) {
  const router = useRouter();
  const search = useSearchParams();
  const result = useQuery(api.groupItems.itemPages, { itemId });
  const fork = useMutation(api.groupItems.fork);
  const review = useMutation(api.groupItems.review);
  const { zoom, setZoom } = useEditorStore();
  const initial = Math.max(0, Number(search.get("page") ?? "1") - 1);
  const [index, setIndex] = useState(initial);

  if (result === undefined) return <div className="h-screen flex items-center justify-center text-zinc-400">Loading…</div>;
  const { item, pages } = result;
  const current = pages[Math.min(index, pages.length - 1)];

  return (
    <div className="h-screen flex flex-col bg-zinc-50">
      <header className="h-12 shrink-0 border-b border-zinc-200 bg-white px-4 flex items-center gap-3">
        <Link href={`/groups/${groupId}`} className="text-zinc-400 hover:text-zinc-900" aria-label="Back to group"><ArrowLeft size={18} /></Link>
        <div className="min-w-0 flex-1">
          <div className="font-medium text-zinc-900 truncate">{item.title}</div>
          <div className="text-xs text-zinc-500">by {item.authorName} · read-only{item.status !== "approved" ? ` · ${item.status}` : ""}</div>
        </div>
        <button onClick={() => setZoom(zoom - 0.1)} className="p-1.5 rounded text-zinc-500 hover:bg-zinc-100" aria-label="Zoom out"><ZoomOut size={16} /></button>
        <span className="text-xs text-zinc-500 w-10 text-center">{Math.round(zoom * 100)}%</span>
        <button onClick={() => setZoom(zoom + 0.1)} className="p-1.5 rounded text-zinc-500 hover:bg-zinc-100" aria-label="Zoom in"><ZoomIn size={16} /></button>
        {item.status === "pending" && item.canReview && (
          <>
            <button onClick={() => void review({ itemId, approve: true }).then(() => toast.success("Approved"))} className="rounded-lg bg-emerald-600 text-white px-3 py-1.5 text-sm">Approve</button>
            <button onClick={() => void review({ itemId, approve: false }).then(() => toast.success("Rejected"))} className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm text-red-600">Reject</button>
          </>
        )}
        {item.status === "approved" && (
          <button
            onClick={async () => {
              const projectId = await fork({ itemId });
              toast.success("Forked into your notebooks");
              router.push(`/project/${projectId}`);
            }}
            className="flex items-center gap-1.5 rounded-lg bg-zinc-900 text-white px-3 py-1.5 text-sm hover:bg-zinc-700"
          >
            <GitFork size={15} /> Fork to my notebooks
          </button>
        )}
      </header>
      <div className="flex-1 flex min-h-0">
        <aside className="w-44 shrink-0 border-r border-zinc-200 bg-white overflow-y-auto p-2 flex flex-col gap-1">
          {pages.map((p, i) => (
            <button
              key={p._id}
              onClick={() => setIndex(i)}
              className={`text-left rounded-md px-2 py-1.5 text-xs ${i === index ? "bg-zinc-900 text-white" : "hover:bg-zinc-100 text-zinc-700"}`}
            >
              <span className="opacity-60 mr-1">{i + 1}</span>
              {p.title}
              {p.meta.background === "pdf" && <span className="ml-1 rounded bg-red-600 px-1 text-[9px] text-white">PDF</span>}
            </button>
          ))}
        </aside>
        {current ? <ReadOnlyPage key={current._id} page={current} /> : <div className="flex-1" />}
      </div>
    </div>
  );
}

export function ItemViewer({ params }: { params: Promise<{ groupId: string; itemId: string }> }) {
  const { groupId, itemId } = use(params);
  return (
    <AuthGate>
      <Viewer groupId={groupId as Id<"groups">} itemId={itemId as Id<"groupItems">} />
    </AuthGate>
  );
}
