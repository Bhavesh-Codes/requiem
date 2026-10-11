"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { PageData, PageMeta, Tool, emptyPage, upgradePageData } from "@/lib/types";
import { hashValue, pageHashes } from "@/lib/hash";
import {
  renderPageToBlob,
  renderInkForOcr,
  highlightedText,
} from "@/lib/canvas/engine";
import { loadPdf, pageTextRuns, type TextRun } from "@/lib/pdf/pdf";
import { CanvasBoard } from "./CanvasBoard";
import { Toolbar } from "./Toolbar";
import { Loading } from "@/components/ui/kit";
import { IndexStatus } from "@/components/ai/IndexStatus";
import { useEditorStore } from "@/stores/editorStore";
import { toast } from "sonner";

const HISTORY_LIMIT = 100;
const AUTOSAVE_MS = 1500;
// Vision OCR + embeddings run only after this much idle time (or on page
// switch / "Index now"), so steady handwriting doesn't burn the AI quota.
const INDEX_IDLE_MS = 45_000;
// stay well under Convex's 1 MB document limit
const INLINE_LIMIT_BYTES = 700_000;
// thumbnail resolution, pixels per PDF point
const THUMB_PX_PER_PT = 0.3;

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
  const meta: PageMeta | undefined = page?.meta;
  // latest meta for async handlers (hashing, thumbnails, OCR render)
  const metaRef = useRef<PageMeta | undefined>(meta);
  useEffect(() => {
    metaRef.current = meta;
  }, [meta]);
  const undoStack = useRef<PageData[]>([]);
  const redoStack = useRef<PageData[]>([]);
  const [historySize, setHistorySize] = useState({ undo: 0, redo: 0 });
  const lastSavedHash = useRef<string>("");
  const dirty = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // mirror of `data` readable from handlers and the async save
  const latest = useRef<PageData | null>(null);
  // latest doSave, for effects that must not re-run when it changes
  const doSaveRef = useRef<() => Promise<void>>(async () => {});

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
      let loaded: PageData = emptyPage();
      try {
        // older (v1) pages are upgraded to page-width units on the fly
        if (page.dataFileUrl) {
          loaded = upgradePageData(await (await fetch(page.dataFileUrl)).json());
        } else {
          loaded = upgradePageData(page.data);
        }
      } catch {
        toast.error("Could not load this page's content");
      }
      if (cancelled) return;
      // resave once if the stored hashes weren't computed the current way
      // (e.g. not yet migrated), so indexing compares like with like
      const expected = pageHashes(
        loaded,
        page.meta.background,
        page.meta.sourceHash,
      );
      const needsResave =
        page.contentHash !== expected.contentHash ||
        (page.inkHash ?? "") !== expected.inkHash;
      lastSavedHash.current = needsResave ? "" : hashValue(loaded);
      setCurrent(loaded);
      if (needsResave) {
        dirty.current = true;
        saveTimer.current = setTimeout(() => void doSaveRef.current(), 500);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [page, data, setCurrent]);

  const inFlightSave = useRef<Promise<void> | null>(null);

  // Persists content + thumbnail only. Indexing is requested separately.
  const doSave = useCallback(async () => {
    const current = latest.current;
    const m = metaRef.current;
    if (!current || !m || !dirty.current) return;
    dirty.current = false;
    const hash = hashValue(current);
    if (hash === lastSavedHash.current) {
      onStatus("saved");
      return;
    }
    onStatus("saving");
    const work = (async () => {
      try {
        const json = JSON.stringify(current);
        let dataFileId: Id<"_storage"> | undefined;
        if (json.length > INLINE_LIMIT_BYTES) {
          dataFileId = await uploadBlob(
            await generateUploadUrl(),
            new Blob([json], { type: "application/json" }),
          );
        }
        const thumbBlob = await renderPageToBlob(m, current, THUMB_PX_PER_PT);
        const thumbnailId = thumbBlob
          ? await uploadBlob(await generateUploadUrl(), thumbBlob)
          : undefined;
        await savePage({
          pageId,
          data: dataFileId ? undefined : current,
          dataFileId,
          ...pageHashes(current, m.background, m.sourceHash),
          thumbnailId,
        });
        lastSavedHash.current = hash;
        onStatus(dirty.current ? "unsaved" : "saved");
      } catch (err) {
        console.error(err);
        dirty.current = true;
        onStatus("error");
        toast.error("Autosave failed — will retry on your next change");
      }
    })();
    inFlightSave.current = work;
    await work;
  }, [generateUploadUrl, onStatus, pageId, savePage]);

  useEffect(() => {
    doSaveRef.current = doSave;
  }, [doSave]);

  // --- indexing for the AI (decoupled from autosave) ------------------------

  const indexStatus = useQuery(api.indexing.status, { pageId });
  const statusRef = useRef(indexStatus);
  useEffect(() => {
    statusRef.current = indexStatus;
  }, [indexStatus]);
  const requestIndex = useMutation(api.indexing.request);
  const indexTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const changedSinceIndex = useRef(false);
  const textRuns = useRef<TextRun[] | null>(null);

  // PDF text under highlighter strokes (text layer, no AI call).
  const highlightFor = useCallback(async (d: PageData, m: PageMeta) => {
    if (m.background !== "pdf" || !m.sourceUrl) return undefined;
    if (!d.strokes.some((s) => s.tool === "highlighter")) return "";
    if (!textRuns.current) {
      const doc = await loadPdf(m.sourceUrl);
      const p = await doc.getPage((m.sourcePageIndex ?? 0) + 1);
      textRuns.current = await pageTextRuns(p);
    }
    return highlightedText(d, textRuns.current);
  }, []);

  const runIndex = useCallback(async () => {
    if (indexTimer.current) clearTimeout(indexTimer.current);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    changedSinceIndex.current = false;
    try {
      // the server must see the current hashes before deciding what to do
      await doSave();
      await inFlightSave.current;
      const current = latest.current;
      const m = metaRef.current;
      if (!current || !m) return;
      const { inkHash } = pageHashes(current, m.background, m.sourceHash);
      let image: { id: Id<"_storage">; inkHash: string } | undefined;
      if (inkHash && inkHash !== statusRef.current?.ocrInkHash) {
        const blob = await renderInkForOcr(current, m);
        if (blob) {
          image = {
            id: await uploadBlob(await generateUploadUrl(), blob),
            inkHash,
          };
        }
      }
      const highlightText = await highlightFor(current, m);
      await requestIndex({ pageId, image, highlightText });
    } catch (err) {
      console.error(err);
      toast.error("Couldn't send this page for indexing");
    }
  }, [doSave, generateUploadUrl, highlightFor, pageId, requestIndex]);

  const runIndexRef = useRef(runIndex);
  useEffect(() => {
    runIndexRef.current = runIndex;
  }, [runIndex]);

  const scheduleSave = useCallback(() => {
    dirty.current = true;
    changedSinceIndex.current = true;
    onStatus("unsaved");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void doSave(), AUTOSAVE_MS);
    if (indexTimer.current) clearTimeout(indexTimer.current);
    indexTimer.current = setTimeout(() => void runIndex(), INDEX_IDLE_MS);
  }, [doSave, onStatus, runIndex]);

  // Opening a page whose index is stale (e.g. the tab was closed before the
  // idle timer fired) catches it up once.
  const checkedStale = useRef(false);
  useEffect(() => {
    if (!indexStatus || !data || checkedStale.current) return;
    checkedStale.current = true;
    if (indexStatus.state === "stale" && !changedSinceIndex.current) {
      void runIndex();
    }
  }, [indexStatus, data, runIndex]);

  // Flush on page switch / leaving the project: save, and index if edited.
  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      if (indexTimer.current) clearTimeout(indexTimer.current);
      if (changedSinceIndex.current) void runIndexRef.current();
      else void doSaveRef.current();
    };
  }, []);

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

  // Accepts an updater so edits arriving faster than React renders all apply
  // to the latest state instead of overwriting each other.
  const commit = useCallback(
    (update: PageData | ((prev: PageData) => PageData)) => {
      const prev = latest.current;
      if (!prev) return;
      const next = typeof update === "function" ? update(prev) : update;
      undoStack.current.push(prev);
      if (undoStack.current.length > HISTORY_LIMIT) undoStack.current.shift();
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

  if (!data || !meta) {
    return (
      <div className="flex flex-1 items-center justify-center bg-brand-lilac">
        <Loading label="Loading page…" fullscreen={false} />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0">
      <div className="flex flex-wrap items-center justify-center gap-3 border-b-2 border-black/90 bg-brand-pale-yellow/60 px-4 py-2">
        <Toolbar
          onUndo={undo}
          onRedo={redo}
          canUndo={historySize.undo > 0}
          canRedo={historySize.redo > 0}
        />
        <IndexStatus status={indexStatus} onIndexNow={() => void runIndex()} />
      </div>
      <CanvasBoard data={data} meta={meta} onCommit={commit} />
    </div>
  );
}
