"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Doc, Id } from "@/convex/_generated/dataModel";
import { PageData, PageMeta, Tool, emptyPage, upgradePageData } from "@/lib/types";
import { hashValue, pageHashes } from "@/lib/hash";
import {
  renderPageToBlob,
  renderInkForOcr,
  highlightedText,
  strokeBounds,
} from "@/lib/canvas/engine";
import { loadPdf, pageTextRuns, type TextRun } from "@/lib/pdf/pdf";
import { CanvasBoard } from "./CanvasBoard";
import { Toolbar } from "./Toolbar";
import { Loading } from "@/components/ui/kit";
import { IndexStatus } from "@/components/ai/IndexStatus";
import { RefineBar, SuggestionCards, type RefineAction } from "@/components/ai/Refine";
import { estimateTextHeight } from "@/convex/lib/notes";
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
  const lastThumbSaveTime = useRef<number>(0);
  const THUMB_INTERVAL_MS = 25_000;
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

        // Only upload a new thumbnail if the page doesn't have one yet,
        // or if at least 25 seconds elapsed since the last thumbnail upload.
        // This avoids uploading dozens of images and re-invalidating the page list on every stroke.
        const shouldUpdateThumb =
          !page?.thumbnailId ||
          Date.now() - lastThumbSaveTime.current > THUMB_INTERVAL_MS;

        let thumbnailId: Id<"_storage"> | undefined;
        if (shouldUpdateThumb) {
          const thumbBlob = await renderPageToBlob(m, current, THUMB_PX_PER_PT);
          if (thumbBlob) {
            thumbnailId = await uploadBlob(await generateUploadUrl(), thumbBlob);
            lastThumbSaveTime.current = Date.now();
          }
        }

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
  }, [generateUploadUrl, onStatus, page?.thumbnailId, pageId, savePage]);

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

  // --- refine: AI suggestions; the page only changes on Accept (undoable) ---

  const tool = useEditorStore((st) => st.tool);
  const selectedIds = useEditorStore((st) => st.selectedIds);
  const suggestions = useQuery(api.refine.listPending, { pageId });
  const createRefinement = useAction(api.refine.create);
  const resolveSuggestion = useMutation(api.refine.resolve);
  const [refining, setRefining] = useState<RefineAction | null>(null);

  const onRefine = useCallback(
    async (action: RefineAction) => {
      const current = latest.current;
      const m = metaRef.current;
      if (!current || !m) return;
      const ids = new Set(useEditorStore.getState().selectedIds);
      const texts = current.texts.filter((t) => ids.has(t.id));
      const strokes = current.strokes.filter((st) => ids.has(st.id));
      setRefining(action);
      const toastId = toast.loading("Refining your selection…");
      try {
        let target;
        if (strokes.length === 0 && texts.length === 1) {
          const t = texts[0];
          if (!t.content.trim()) throw new Error("That text box is empty.");
          target = {
            kind: "text" as const,
            textBoxId: t.id,
            text: t.content,
            anchor: { x: t.x, y: t.y, w: t.w, h: t.h },
          };
        } else if (strokes.length > 0) {
          const blob = await renderInkForOcr({ v: 2, strokes, texts: [] }, m);
          if (!blob) throw new Error("Select handwriting (pen strokes) to refine.");
          let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
          for (const st of strokes) {
            const b = strokeBounds(st);
            minX = Math.min(minX, b.minX);
            minY = Math.min(minY, b.minY);
            maxX = Math.max(maxX, b.maxX);
            maxY = Math.max(maxY, b.maxY);
          }
          target = {
            kind: "ink" as const,
            imageId: await uploadBlob(await generateUploadUrl(), blob),
            anchor: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
          };
        } else {
          throw new Error("Select one text box, or some handwriting, to refine.");
        }
        await createRefinement({ pageId, action, target });
        toast.success("Suggestion ready. Review it at the bottom right.", { id: toastId });
      } catch (err) {
        const message =
          err && typeof err === "object" && "data" in err && typeof err.data === "string"
            ? err.data
            : err instanceof Error && !err.message.includes("[CONVEX")
              ? err.message
              : "Couldn't refine the selection. Please try again.";
        toast.error(message, { id: toastId });
      } finally {
        setRefining(null);
      }
    },
    [createRefinement, generateUploadUrl, pageId],
  );

  const acceptSuggestion = useCallback(
    (sg: Doc<"suggestions">, finalText: string) => {
      commit((prev) => {
        const box = sg.targetKind === "text" ? prev.texts.find((t) => t.id === sg.targetId) : undefined;
        if (box) {
          return {
            ...prev,
            texts: prev.texts.map((t) =>
              t.id === box.id
                ? { ...t, content: finalText, h: Math.max(t.h, estimateTextHeight(finalText, t.w, t.fontSize)) }
                : t,
            ),
          };
        }
        // Handwriting can't be rewritten in place: add a typed block beside it
        // (right margin if there's room), otherwise below everything on the page.
        const a = sg.anchor ?? { x: 60, y: 60, w: 0, h: 0 };
        const fontSize = 20;
        const occupied = [
          ...prev.strokes.map((st) => {
            const b = strokeBounds(st);
            return { x1: b.minX - st.size, y1: b.minY - st.size, x2: b.maxX + st.size, y2: b.maxY + st.size };
          }),
          ...prev.texts.map((t) => ({ x1: t.x, y1: t.y, x2: t.x + t.w, y2: t.y + t.h })),
        ];
        const free = (x: number, y: number, w: number, h: number) =>
          occupied.every((r) => x + w < r.x1 || x > r.x2 || y + h < r.y1 || y > r.y2);
        const room = 1000 - (a.x + a.w) - 40;
        let x = a.x + a.w + 24;
        let y = a.y;
        let w = Math.min(380, room);
        if (room < 260 || !free(x, y, w, estimateTextHeight(finalText, w, fontSize))) {
          const bottom = occupied.reduce((m, r) => Math.max(m, r.y2), 0);
          x = 60;
          y = bottom + 30;
          w = 700;
        }
        return {
          ...prev,
          texts: [
            ...prev.texts,
            {
              id: `t_ai_${Date.now().toString(36)}`,
              x,
              y,
              w,
              h: estimateTextHeight(finalText, w, fontSize),
              content: finalText,
              fontSize,
              color: "#6d28d9",
            },
          ],
        };
      });
      void resolveSuggestion({ suggestionId: sg._id, accept: true, finalText });
      toast.success("Change applied", { action: { label: "Undo", onClick: () => undo() } });
    },
    [commit, resolveSuggestion, undo],
  );

  if (!data || !meta) {
    return (
      <div className="flex flex-1 items-center justify-center bg-brand-lilac">
        <Loading label="Loading page…" fullscreen={false} />
      </div>
    );
  }

  return (
    <div className="relative flex-1 flex flex-col min-w-0 min-h-0">
      <div className="flex flex-wrap items-center justify-center gap-3 border-b-2 border-black/90 bg-brand-pale-yellow/60 px-4 py-2">
        <Toolbar
          onUndo={undo}
          onRedo={redo}
          canUndo={historySize.undo > 0}
          canRedo={historySize.redo > 0}
        />
        <IndexStatus status={indexStatus} onIndexNow={() => void runIndex()} />
        {tool === "select" && selectedIds.length > 0 && (
          <RefineBar busy={refining} onRefine={(a) => void onRefine(a)} />
        )}
      </div>
      <CanvasBoard data={data} meta={meta} onCommit={commit} />
      <SuggestionCards
        suggestions={suggestions ?? []}
        onAccept={acceptSuggestion}
        onReject={(sg) => {
          void resolveSuggestion({ suggestionId: sg._id, accept: false });
          toast("Suggestion rejected; your page is unchanged");
        }}
      />
    </div>
  );
}
