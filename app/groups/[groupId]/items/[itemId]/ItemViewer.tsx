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
import { AppLogo, Button, Chip, Loading, cx } from "@/components/ui/kit";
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
  if (!data) return <div className="flex-1 bg-brand-lilac"><Loading label="Loading page…" fullscreen={false} /></div>;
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

  if (result === undefined) return <Loading label="Loading…" />;
  const { item, pages } = result;
  const current = pages[Math.min(index, pages.length - 1)];

  return (
    <div className="flex h-screen flex-col bg-brand-lilac">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b-2 border-black bg-brand-yellow px-3 sm:px-4">
        <Link
          href={`/groups/${groupId}`}
          className="grid size-9 shrink-0 place-items-center rounded-full transition-colors hover:bg-black/10"
          aria-label="Back to group"
        >
          <ArrowLeft size={18} />
        </Link>
        <div className="hidden sm:block">
          <AppLogo compact />
        </div>
        <div className="min-w-0 flex-1 sm:ml-2">
          <div className="truncate font-display text-xl leading-tight tracking-tight">{item.title}</div>
          <div className="truncate text-xs font-bold text-black/65">
            by {item.authorName} · read-only{item.status !== "approved" ? ` · ${item.status}` : ""}
          </div>
        </div>
        <div className="flex items-center rounded-full bg-white/70 px-1">
          <button onClick={() => setZoom(zoom - 0.1)} className="grid size-8 place-items-center rounded-full transition-colors hover:bg-white" aria-label="Zoom out"><ZoomOut size={15} /></button>
          <span className="w-11 text-center text-xs font-bold tabular-nums">{Math.round(zoom * 100)}%</span>
          <button onClick={() => setZoom(zoom + 0.1)} className="grid size-8 place-items-center rounded-full transition-colors hover:bg-white" aria-label="Zoom in"><ZoomIn size={15} /></button>
        </div>
        {item.status === "pending" && item.canReview && (
          <>
            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={() => void review({ itemId, approve: true }).then(() => toast.success("Approved"))}>Approve</Button>
            <Button size="sm" variant="outline" className="text-red-600" onClick={() => void review({ itemId, approve: false }).then(() => toast.success("Rejected"))}>Reject</Button>
          </>
        )}
        {item.status === "approved" && (
          <Button
            variant="accent"
            onClick={async () => {
              const projectId = await fork({ itemId });
              toast.success("Forked into your notebooks");
              router.push(`/project/${projectId}`);
            }}
          >
            <GitFork size={15} /> <span className="hidden sm:inline">Fork to my notebooks</span>
            <span className="sm:hidden">Fork</span>
          </Button>
        )}
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-44 shrink-0 flex-col gap-1.5 overflow-y-auto border-r-2 border-black bg-brand-paper p-2.5 max-sm:w-28">
          {pages.map((p, i) => (
            <button
              key={p._id}
              onClick={() => setIndex(i)}
              className={cx(
                "rounded-2xl border-2 px-3 py-2 text-left text-xs font-semibold transition-colors",
                i === index
                  ? "border-black bg-black text-white"
                  : "border-transparent text-black/80 hover:bg-brand-pale-yellow",
              )}
            >
              <span className="mr-1 opacity-60">{i + 1}</span>
              {p.title}
              {p.meta.background === "pdf" && <Chip tone="pink" className="ml-1 !px-1.5 !py-0 text-[9px] text-black">PDF</Chip>}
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
