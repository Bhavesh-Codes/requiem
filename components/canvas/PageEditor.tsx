"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { PageData, EMPTY_PAGE, clonePage, Tool } from "@/lib/types";
import { hashPageData } from "@/lib/hash";
import { renderPageToBlob } from "@/lib/canvas/engine";
import { CanvasBoard } from "./CanvasBoard";
import { Toolbar } from "./Toolbar";
import { useEditorStore } from "@/stores/editorStore";
import { toast } from "sonner";

const HISTORY_LIMIT = 100;
const AUTOSAVE_MS = 1500;
// stay well under Convex's 1 MB document limit
const INLINE_LIMIT_BYTES = 700_000;

export type SaveStatus = "saved" | "saving" | "unsaved" | "error";

async function uploadBlob(uploadUrl: string, blob: Blob) {
  const res = await fetch(uploadUrl, {
    method: "POST",
    headers: { "Content-Type": blob.type },
    body: blob,
  });
  if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
  const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
  return storageId;
}

export function PageEditor({
  pageId,
  onStatus,
}: {
  pageId: Id<"pages">;
  onStatus: (s: SaveStatus) => void;
}) {
  const page = useQuery(api.pages.get, { pageId });
  const savePage = useMutation(api.pages.save);
  const generateUploadUrl = useMutation(api.pages.generateUploadUrl);

  const [data, setData] = useState<PageData | null>(null);
  const undoStack = useRef<PageData[]>([]);
  const redoStack = useRef<PageData[]>([]);
  const [historySize, setHistorySize] = useState({ undo: 0, redo: 0 });
  const lastSavedHash = useRef<string>("");
  const dirty = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // mirror of `data` readable from handlers and the async save
  const latest = useRef<PageData | null>(null);

  const setCurrent = useCallback((next: PageData) => {
    latest.current = next;
    setData(next);
    setHistorySize({
      undo: undoStack.current.length,
      redo: redoStack.current.length,
    });
  }, []);

  // Load the page once; afterwards local state is the source of truth.
  useEffect(() => {
    if (!page || data) return;
    let cancelled = false;
    (async () => {
      let loaded: PageData = clonePage(EMPTY_PAGE);
      try {
        if (page.dataFileUrl) {
          loaded = (await (await fetch(page.dataFileUrl)).json()) as PageData;
        } else if (page.data) {
          loaded = page.data as PageData;
        }
      } catch {
        toast.error("Could not load this page's content");
      }
      if (cancelled) return;
      lastSavedHash.current = page.contentHash || hashPageData(loaded);
      setCurrent({
        strokes: loaded.strokes ?? [],
        texts: loaded.texts ?? [],
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [page, data, setCurrent]);

  const doSave = useCallback(async () => {
    const current = latest.current;
    if (!current || !dirty.current) return;
    dirty.current = false;
    const hash = hashPageData(current);
    if (hash === lastSavedHash.current) {
      onStatus("saved");
      return;
    }
    onStatus("saving");
    try {
      const json = JSON.stringify(current);
      let dataFileId: Id<"_storage"> | undefined;
      if (json.length > INLINE_LIMIT_BYTES) {
        dataFileId = await uploadBlob(
          await generateUploadUrl(),
          new Blob([json], { type: "application/json" }),
        );
      }
      const thumbBlob = await renderPageToBlob(current, 0.25);
      const thumbnailId = thumbBlob
        ? await uploadBlob(await generateUploadUrl(), thumbBlob)
        : undefined;
      // ~1500px wide render for handwriting extraction; skipped for empty pages
      let imageId: Id<"_storage"> | undefined;
      if (current.strokes.length > 0) {
        const imgBlob = await renderPageToBlob(current, 1.8);
        if (imgBlob) imageId = await uploadBlob(await generateUploadUrl(), imgBlob);
      }
      await savePage({
        pageId,
        data: dataFileId ? undefined : current,
        dataFileId,
        contentHash: hash,
        thumbnailId,
        imageId,
      });
      lastSavedHash.current = hash;
      onStatus(dirty.current ? "unsaved" : "saved");
    } catch (err) {
      console.error(err);
      dirty.current = true;
      onStatus("error");
      toast.error("Autosave failed — will retry on your next change");
    }
  }, [generateUploadUrl, onStatus, pageId, savePage]);

  const scheduleSave = useCallback(() => {
    dirty.current = true;
    onStatus("unsaved");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void doSave(), AUTOSAVE_MS);
  }, [doSave, onStatus]);

  // Flush pending save when switching pages / leaving.
  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      void doSave();
    };
  }, [doSave]);

  useEffect(() => {
    function beforeUnload(e: BeforeUnloadEvent) {
      if (dirty.current) {
        void doSave();
        e.preventDefault();
      }
    }
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [doSave]);

  const commit = useCallback(
    (next: PageData) => {
      if (latest.current) {
        undoStack.current.push(latest.current);
        if (undoStack.current.length > HISTORY_LIMIT) undoStack.current.shift();
      }
      redoStack.current = [];
      setCurrent(next);
      scheduleSave();
    },
    [scheduleSave, setCurrent],
  );

  const undo = useCallback(() => {
    const prev = undoStack.current.pop();
    if (!prev || !latest.current) return;
    redoStack.current.push(latest.current);
    useEditorStore.getState().setSelectedIds([]);
    setCurrent(prev);
    scheduleSave();
  }, [scheduleSave, setCurrent]);

  const redo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next || !latest.current) return;
    undoStack.current.push(latest.current);
    useEditorStore.getState().setSelectedIds([]);
    setCurrent(next);
    scheduleSave();
  }, [scheduleSave, setCurrent]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const map: Record<string, Tool> = {
          p: "pen",
          h: "highlighter",
          e: "eraser",
          t: "text",
          v: "select",
          g: "pan",
        };
        const t = map[e.key.toLowerCase()];
        if (t) useEditorStore.getState().setTool(t);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  if (!data) {
    return (
      <div className="flex-1 flex items-center justify-center text-zinc-400 bg-zinc-100">
        Loading page…
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0">
      <div className="px-4 py-2 flex justify-center border-b border-zinc-200 bg-zinc-50">
        <Toolbar
          onUndo={undo}
          onRedo={redo}
          canUndo={historySize.undo > 0}
          canRedo={historySize.redo > 0}
        />
      </div>
      <CanvasBoard data={data} onCommit={commit} />
    </div>
  );
}
