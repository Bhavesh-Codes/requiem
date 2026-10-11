"use client";

import { useMutation } from "convex/react";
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
import { useState } from "react";
import { PromptDialog } from "@/components/PromptDialog";

export interface PageSummary {
  _id: Id<"pages">;
  title: string;
  order: string;
  thumbnailUrl: string | null;
}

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
      className={`group rounded-lg p-2 cursor-pointer select-none ${
        active ? "bg-zinc-900/5 ring-2 ring-zinc-900" : "hover:bg-zinc-100"
      }`}
    >
      <div className="aspect-[840/1188] bg-white border border-zinc-200 rounded overflow-hidden flex items-center justify-center">
        {page.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={page.thumbnailUrl} alt="" className="w-full h-full object-cover" draggable={false} />
        ) : (
          <FileText size={18} className="text-zinc-300" />
        )}
      </div>
      <div className="flex items-center gap-1 mt-1.5">
        <span className="text-[10px] text-zinc-400 w-4">{index + 1}</span>
        <span className="text-xs text-zinc-700 truncate flex-1">{page.title}</span>
        <div className="hidden group-hover:flex gap-0.5">
          <button
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onRename();
            }}
            className="p-0.5 text-zinc-400 hover:text-zinc-900"
            title="Rename page"
          >
            <Pencil size={11} />
          </button>
          <button
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="p-0.5 text-zinc-400 hover:text-red-600"
            title="Delete page"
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
    const id = await createPage({ projectId, order });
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
    <aside className="w-40 shrink-0 border-r border-zinc-200 bg-white flex flex-col">
      <div className="p-2 flex gap-1 border-b border-zinc-200">
        <button
          onClick={() => void addPage(true)}
          className="flex-1 flex items-center justify-center gap-1 rounded-md bg-zinc-900 text-white text-xs py-1.5 hover:bg-zinc-700"
          title="Add page after current"
        >
          <Plus size={13} /> Page
        </button>
        <button
          onClick={() => void addPage(false)}
          className="rounded-md border border-zinc-200 text-xs px-2 hover:bg-zinc-50"
          title="Add page at end"
        >
          End
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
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
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-6 max-w-sm w-full shadow-lg">
            <h3 className="font-semibold text-zinc-900">Delete “{confirmDelete.title}”?</h3>
            <p className="text-sm text-zinc-500 mt-1">This cannot be undone.</p>
            <div className="flex justify-end gap-2 mt-5">
              <button
                onClick={() => setConfirmDelete(null)}
                className="rounded-lg px-3 py-1.5 text-sm border border-zinc-200 hover:bg-zinc-50"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  const id = confirmDelete._id;
                  setConfirmDelete(null);
                  if (id === currentPageId) {
                    const other = pages.find((p) => p._id !== id);
                    if (other) onSelect(other._id);
                  }
                  await removePage({ pageId: id });
                }}
                className="rounded-lg px-3 py-1.5 text-sm bg-red-600 text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
