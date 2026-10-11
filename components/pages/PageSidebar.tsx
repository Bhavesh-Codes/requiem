"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { generateKeyBetween } from "fractional-indexing";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Plus, Pencil, Trash2, FileText } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { renderPdfPageCached } from "@/lib/pdf/pdf";
import { PromptDialog } from "@/components/PromptDialog";
import { Button, ConfirmDialog, cx, selectClass } from "@/components/ui/kit";

export interface PageSummary {
  _id: Id<"pages">;
  title: string;
  order: string;
  thumbnailUrl: string | null;
  background: "blank" | "pdf";
  sourceName: string | null;
  sourceUrl?: string | null;
  sourcePageIndex?: number;
}

// Unsaved PDF pages have no stored thumbnail yet: render one from the PDF.
function PdfThumb({ url, index }: { url: string; index: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    renderPdfPageCached(url, index, 0.25)
      .then((src) => {
        const el = ref.current;
        if (cancelled || !el) return;
        el.width = src.width;
        el.height = src.height;
        el.getContext("2d")!.drawImage(src, 0, 0);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [url, index]);
  return <canvas ref={ref} className="w-full h-full object-contain" />;
}

type Template = "none" | "ruled" | "grid" | "dotted";

function SortablePage({
  page,
  index,
  active,
  onSelect,
  onRename,
  onDelete,
}: {
  page: PageSummary;
  index: number;
  active: boolean;
  onSelect: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: page._id });
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
      {...attributes}
      {...listeners}
      onClick={onSelect}
      className="group cursor-pointer select-none rounded-2xl p-1.5"
    >
      <div
        className={cx(
          "relative flex aspect-[1/1.414] items-center justify-center overflow-hidden rounded-lg border-2 bg-white transition-[border-color,box-shadow]",
          active
            ? "border-black shadow-[3px_4px_0_var(--color-brand-violet)]"
            : "border-black/15 group-hover:border-black/60",
        )}
      >
        {page.background === "pdf" && (
          <span
            className="absolute left-1 top-1 z-10 rounded-full bg-black px-1.5 py-px text-[9px] font-bold text-white"
            title={page.sourceName ?? "PDF page"}
          >
            PDF
          </span>
        )}
        {page.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={page.thumbnailUrl} alt="" className="h-full w-full object-contain" draggable={false} />
        ) : page.background === "pdf" && page.sourceUrl ? (
          <PdfThumb url={page.sourceUrl} index={page.sourcePageIndex ?? 0} />
        ) : (
          <FileText size={18} className="text-black/20" />
        )}
      </div>
      <div className="mt-1.5 flex items-center gap-1.5 px-0.5">
        <span
          className={cx(
            "grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold",
            active ? "bg-black text-white" : "bg-black/10 text-black/60",
          )}
        >
          {index + 1}
        </span>
        <span className={cx("flex-1 truncate text-xs", active ? "font-bold" : "font-semibold text-black/70")}>
          {page.title}
        </span>
        <div className="hidden gap-0.5 group-hover:flex group-focus-within:flex">
          <button
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onRename();
            }}
            className="rounded-full p-1 text-black/50 transition-colors hover:bg-black/10 hover:text-black"
            title="Rename page"
            aria-label="Rename page"
          >
            <Pencil size={11} />
          </button>
          <button
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="rounded-full p-1 text-black/50 transition-colors hover:bg-red-600 hover:text-white"
            title="Delete page"
            aria-label="Delete page"
          >
            <Trash2 size={11} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function PageSidebar({
  projectId,
  pages,
  currentPageId,
  onSelect,
}: {
  projectId: Id<"projects">;
  pages: PageSummary[];
  currentPageId: Id<"pages"> | null;
  onSelect: (id: Id<"pages">) => void;
}) {
  const createPage = useMutation(api.pages.create);
  const renamePage = useMutation(api.pages.rename);
  const removePage = useMutation(api.pages.remove);
  const reorderPage = useMutation(api.pages.reorder).withOptimisticUpdate(
    (store, args) => {
      const list = store.getQuery(api.pages.listForProject, { projectId });
      if (!list) return;
      const next = list
        .map((p) => (p._id === args.pageId ? { ...p, order: args.order } : p))
        .sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));
      store.setQuery(api.pages.listForProject, { projectId }, next);
    },
  );
  const [confirmDelete, setConfirmDelete] = useState<PageSummary | null>(null);
  const [renaming, setRenaming] = useState<PageSummary | null>(null);
  const [template, setTemplate] = useState<Template>("none");
  const sources = useQuery(api.sources.listForProject, { projectId });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  async function addPage(afterCurrent: boolean) {
    let order: string;
    const idx = pages.findIndex((p) => p._id === currentPageId);
    if (afterCurrent && idx >= 0) {
      order = generateKeyBetween(pages[idx].order, pages[idx + 1]?.order ?? null);
    } else {
      order = generateKeyBetween(pages[pages.length - 1]?.order ?? null, null);
    }
    const id = await createPage({
      projectId,
      order,
      template: template === "none" ? undefined : template,
    });
    onSelect(id);
  }

  function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIndex = pages.findIndex((p) => p._id === active.id);
    const newIndex = pages.findIndex((p) => p._id === over.id);
    const moved = arrayMove(pages, oldIndex, newIndex);
    const before = moved[newIndex - 1]?.order ?? null;
    const after = moved[newIndex + 1]?.order ?? null;
    void reorderPage({
      pageId: active.id as Id<"pages">,
      order: generateKeyBetween(before, after),
    });
  }

  return (
    <aside className="flex w-44 shrink-0 flex-col border-r-2 border-black bg-white">
      <div className="flex gap-1.5 border-b-2 border-black/10 p-2.5">
        <Button
          variant="accent"
          size="sm"
          className="flex-1"
          onClick={() => void addPage(true)}
          title="Add page after current"
        >
          <Plus size={14} /> Page
        </Button>
        <Button variant="soft" size="sm" onClick={() => void addPage(false)} title="Add page at end">
          End
        </Button>
      </div>
      <div className="border-b-2 border-black/10 px-2.5 py-2">
        <select
          value={template}
          onChange={(e) => setTemplate(e.target.value as Template)}
          aria-label="Paper for new pages"
          className={selectClass}
        >
          <option value="none">Plain paper</option>
          <option value="ruled">Ruled paper</option>
          <option value="grid">Grid paper</option>
          <option value="dotted">Dotted paper</option>
        </select>
      </div>
      {sources && sources.length > 0 && (
        <div className="flex flex-col gap-2 border-b-2 border-black/10 px-2.5 py-2">
          {sources.map((s) => (
            <div key={s._id} className="text-[10px] font-semibold text-black/60" title={s.name}>
              <div className="truncate text-black">{s.name}</div>
              <div className={s.failed ? "text-red-600" : ""}>
                {s.indexed >= s.pageCount
                  ? `Indexed ${s.pageCount}/${s.pageCount}`
                  : `Indexed ${s.indexed}/${s.pageCount}${s.failed ? ` · ${s.failed} failed` : ""}`}
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/10">
                <div
                  className="h-full rounded-full bg-brand-green transition-all"
                  style={{ width: `${(100 * s.indexed) / Math.max(1, s.pageCount)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-1 flex-col gap-1 overflow-y-auto p-2">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={pages.map((p) => p._id)} strategy={verticalListSortingStrategy}>
            {pages.map((p, i) => (
              <SortablePage
                key={p._id}
                page={p}
                index={i}
                active={p._id === currentPageId}
                onSelect={() => onSelect(p._id)}
                onRename={() => setRenaming(p)}
                onDelete={() => setConfirmDelete(p)}
              />
            ))}
          </SortableContext>
        </DndContext>
      </div>

      {renaming && (
        <PromptDialog
          title="Rename page"
          initialValue={renaming.title}
          onConfirm={(title) => {
            const id = renaming._id;
            setRenaming(null);
            void renamePage({ pageId: id, title });
          }}
          onCancel={() => setRenaming(null)}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title={`Delete “${confirmDelete.title}”?`}
          message="This cannot be undone."
          onCancel={() => setConfirmDelete(null)}
          onConfirm={async () => {
            const id = confirmDelete._id;
            setConfirmDelete(null);
            if (id === currentPageId) {
              const other = pages.find((p) => p._id !== id);
              if (other) onSelect(other._id);
            }
            await removePage({ pageId: id });
          }}
        />
      )}
    </aside>
  );
}
