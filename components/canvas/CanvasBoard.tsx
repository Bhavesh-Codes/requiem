"use client";

import {
  useRef,
  useEffect,
  useState,
  useCallback,
  PointerEvent as ReactPointerEvent,
} from "react";
import {
  PageData,
  PageMeta,
  Stroke,
  TextBox,
  REF_W,
  PX_PER_PT,
  pageHeightUnits,
  clonePage,
} from "@/lib/types";
import {
  drawStroke,
  drawBackground,
  hitStroke,
  strokeBounds,
  simplifyPoints,
  TEXT_PAD,
} from "@/lib/canvas/engine";
import { useEditorStore } from "@/stores/editorStore";

let idCounter = 0;
function newId(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}_${(idCounter++).toString(36)}`;
}

interface Props {
  data: PageData;
  meta: PageMeta;
  // completed operation -> history + autosave; updaters apply to the latest state
  onCommit: (update: PageData | ((prev: PageData) => PageData)) => void;
  readOnly?: boolean;
}

type TextChange = "preview" | "commit" | "finish";
const TYPING_COMMIT_MS = 800;

type SelBox = { x1: number; y1: number; x2: number; y2: number } | null;

// The background (blank paper / template / PDF page), on its own canvas so
// ink redraws never re-render the PDF.
function BackgroundLayer({
  meta,
  pxPerPt,
  cssWidth,
  cssHeight,
}: {
  meta: PageMeta;
  pxPerPt: number;
  cssWidth: number;
  cssHeight: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { background, sourceUrl, sourcePageIndex, template, width, height } = meta;
  useEffect(() => {
    let cancelled = false;
    const off = document.createElement("canvas");
    drawBackground(
      off,
      { background, sourceUrl, sourcePageIndex, template, width, height },
      pxPerPt,
    )
      .then(() => {
        const el = ref.current;
        if (cancelled || !el) return;
        el.width = off.width;
        el.height = off.height;
        el.getContext("2d")!.drawImage(off, 0, 0);
      })
      .catch((err) => console.error("background render failed", err));
    return () => {
      cancelled = true;
    };
  }, [background, sourceUrl, sourcePageIndex, template, width, height, pxPerPt]);
  return (
    <canvas
      ref={ref}
      className="absolute inset-0 pointer-events-none"
      style={{ width: cssWidth, height: cssHeight }}
    />
  );
}

export function CanvasBoard({ data, meta, onCommit, readOnly = false }: Props) {
  const { tool: selectedTool, color, size, zoom, selectedIds, setSelectedIds } =
    useEditorStore();
  const tool = readOnly ? "pan" : selectedTool;

  // page geometry: CSS size and k = CSS pixels per page unit
  const cssWidth = meta.width * PX_PER_PT * zoom;
  const cssHeight = meta.height * PX_PER_PT * zoom;
  const k = cssWidth / REF_W;
  const heightUnits = pageHeightUnits(meta.width, meta.height);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cacheRef = useRef<HTMLCanvasElement | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  const liveStroke = useRef<Stroke | null>(null);
  const erased = useRef<Set<string>>(new Set());
  const panStart = useRef<{ x: number; y: number; sl: number; st: number } | null>(null);
  const moveStart = useRef<{
    x: number;
    y: number;
    orig: PageData;
    moved: boolean;
  } | null>(null);
  const [selBox, setSelBoxState] = useState<SelBox>(null);
  // handlers read these refs: events can arrive before React re-renders
  const selBoxRef = useRef<SelBox>(null);
  const setSelBox = (b: SelBox) => {
    selBoxRef.current = b;
    setSelBoxState(b);
  };
  const [editingText, setEditingText] = useState<string | null>(null);
  // uncommitted result of an in-progress move/resize
  const [preview, setPreviewState] = useState<PageData | null>(null);
  const previewRef = useRef<PageData | null>(null);
  const setPreview = (p: PageData | null) => {
    previewRef.current = p;
    setPreviewState(p);
  };

  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const pxPerUnit = k * dpr; // device pixels per page unit

  // --- ink rendering: finished strokes cached, live stroke on top ----------

  const rebuildCacheFrom = useCallback(
    (d: PageData) => {
      if (!cacheRef.current) cacheRef.current = document.createElement("canvas");
      const cache = cacheRef.current;
      cache.width = Math.round(cssWidth * dpr);
      cache.height = Math.round(cssHeight * dpr);
      const ctx = cache.getContext("2d")!;
      ctx.scale(pxPerUnit, pxPerUnit);
      for (const s of d.strokes) {
        if (!erased.current.has(s.id)) drawStroke(ctx, s);
      }
    },
    [cssWidth, cssHeight, dpr, pxPerUnit],
  );

  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !cacheRef.current) return;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(cacheRef.current, 0, 0);
    if (liveStroke.current) {
      ctx.scale(pxPerUnit, pxPerUnit);
      drawStroke(ctx, liveStroke.current);
    }
  }, [pxPerUnit]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
    rebuildCacheFrom(data);
    paint();
  }, [data, cssWidth, cssHeight, dpr, rebuildCacheFrom, paint]);

  // --- helpers --------------------------------------------------------------

  function pagePoint(e: ReactPointerEvent): [number, number] {
    const rect = pageRef.current!.getBoundingClientRect();
    return [(e.clientX - rect.left) / k, (e.clientY - rect.top) / k];
  }

  function selectionBounds() {
    if (selectedIds.length === 0) return null;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const s of data.strokes) {
      if (!selectedIds.includes(s.id)) continue;
      const b = strokeBounds(s);
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
    }
    for (const t of data.texts) {
      if (!selectedIds.includes(t.id)) continue;
      minX = Math.min(minX, t.x);
      minY = Math.min(minY, t.y);
      maxX = Math.max(maxX, t.x + t.w);
      maxY = Math.max(maxY, t.y + t.h);
    }
    if (minX === Infinity) return null;
    return { minX, minY, maxX, maxY };
  }

  // --- pointer events -------------------------------------------------------

  function onPointerDown(e: ReactPointerEvent) {
    if (editingText) return; // let the textarea handle it
    const [x, y] = pagePoint(e);
    (e.target as Element).setPointerCapture?.(e.pointerId);

    if (tool === "pen" || tool === "highlighter") {
      liveStroke.current = {
        id: newId("s"),
        tool,
        color,
        size: tool === "highlighter" ? Math.max(size * 3, 16) : size,
        points: [[x, y, e.pressure || 0.5]],
      };
      paint();
    } else if (tool === "eraser") {
      erased.current = new Set();
      eraseAt(x, y);
    } else if (tool === "pan") {
      const sc = scrollRef.current!;
      panStart.current = {
        x: e.clientX,
        y: e.clientY,
        sl: sc.scrollLeft,
        st: sc.scrollTop,
      };
    } else if (tool === "text") {
      // otherwise the default mousedown focus change blurs (and drops) the new box
      e.preventDefault();
      const t: TextBox = {
        id: newId("t"),
        x,
        y,
        w: 285,
        h: 72,
        content: "",
        fontSize: 22,
        color,
      };
      onCommit((prev) => ({ ...prev, texts: [...prev.texts, t] }));
      setEditingText(t.id);
    } else if (tool === "select") {
      const b = selectionBounds();
      if (b && x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY) {
        moveStart.current = { x, y, orig: clonePage(data), moved: false };
      } else {
        setSelectedIds([]);
        setSelBox({ x1: x, y1: y, x2: x, y2: y });
      }
    }
  }

  function eraseAt(x: number, y: number) {
    let changed = false;
    for (const s of data.strokes) {
      if (!erased.current.has(s.id) && hitStroke(s, x, y, 10)) {
        erased.current.add(s.id);
        changed = true;
      }
    }
    if (changed) {
      rebuildCacheFrom(data);
      paint();
    }
  }

  function onPointerMove(e: ReactPointerEvent) {
    if (tool === "pen" || tool === "highlighter") {
      if (!liveStroke.current) return;
      const [x, y] = pagePoint(e);
      liveStroke.current.points.push([x, y, e.pressure || 0.5]);
      paint();
    } else if (tool === "eraser" && e.buttons) {
      const [x, y] = pagePoint(e);
      eraseAt(x, y);
    } else if (tool === "pan" && panStart.current) {
      const sc = scrollRef.current!;
      sc.scrollLeft = panStart.current.sl - (e.clientX - panStart.current.x);
      sc.scrollTop = panStart.current.st - (e.clientY - panStart.current.y);
    } else if (tool === "select") {
      const [x, y] = pagePoint(e);
      if (moveStart.current) {
        const dx = x - moveStart.current.x;
        const dy = y - moveStart.current.y;
        if (Math.abs(dx) + Math.abs(dy) > 1) moveStart.current.moved = true;
        const next = clonePage(moveStart.current.orig);
        for (const s of next.strokes) {
          if (selectedIds.includes(s.id)) {
            s.points = s.points.map(([px, py, p]) => [px + dx, py + dy, p]);
          }
        }
        for (const t of next.texts) {
          if (selectedIds.includes(t.id)) {
            t.x += dx;
            t.y += dy;
          }
        }
        setPreview(next);
        rebuildCacheFrom(next);
        paint();
      } else if (selBoxRef.current) {
        setSelBox({ ...selBoxRef.current, x2: x, y2: y });
      }
    }
  }

  function onPointerUp() {
    if (tool === "pen" || tool === "highlighter") {
      if (liveStroke.current && liveStroke.current.points.length > 0) {
        const s = liveStroke.current;
        s.points = simplifyPoints(s.points);
        liveStroke.current = null;
        onCommit((prev) => ({ ...prev, strokes: [...prev.strokes, s] }));
      }
      liveStroke.current = null;
    } else if (tool === "eraser") {
      if (erased.current.size > 0) {
        const gone = erased.current;
        erased.current = new Set();
        onCommit((prev) => ({
          ...prev,
          strokes: prev.strokes.filter((s) => !gone.has(s.id)),
        }));
      }
    } else if (tool === "pan") {
      panStart.current = null;
    } else if (tool === "select") {
      if (moveStart.current) {
        if (moveStart.current.moved && previewRef.current) {
          onCommit(previewRef.current);
        }
        moveStart.current = null;
        setPreview(null);
      } else if (selBoxRef.current) {
        const selBox = selBoxRef.current;
        const minX = Math.min(selBox.x1, selBox.x2);
        const maxX = Math.max(selBox.x1, selBox.x2);
        const minY = Math.min(selBox.y1, selBox.y2);
        const maxY = Math.max(selBox.y1, selBox.y2);
        const ids: string[] = [];
        for (const s of data.strokes) {
          const b = strokeBounds(s);
          if (
            b.minX >= minX &&
            b.maxX <= maxX &&
            b.minY >= minY &&
            b.maxY <= maxY
          ) {
            ids.push(s.id);
          }
        }
        for (const t of data.texts) {
          if (
            t.x >= minX &&
            t.x + t.w <= maxX &&
            t.y >= minY &&
            t.y + t.h <= maxY
          ) {
            ids.push(t.id);
          }
        }
        setSelectedIds(ids);
        setSelBox(null);
      }
    }
  }

  // Delete selection with keyboard
  useEffect(() => {
    if (readOnly) return;
    function onKey(e: KeyboardEvent) {
      if (
        (e.key === "Delete" || e.key === "Backspace") &&
        selectedIds.length > 0 &&
        !editingText &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        const ids = new Set(selectedIds);
        setSelectedIds([]);
        onCommit((prev) => ({
          ...prev,
          strokes: prev.strokes.filter((s) => !ids.has(s.id)),
          texts: prev.texts.filter((t) => !ids.has(t.id)),
        }));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedIds, editingText, onCommit, setSelectedIds, readOnly]);

  // ctrl+wheel zoom
  useEffect(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    function onWheel(e: WheelEvent) {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const { zoom, setZoom } = useEditorStore.getState();
      setZoom(zoom - Math.sign(e.deltaY) * 0.1);
    }
    sc.addEventListener("wheel", onWheel, { passive: false });
    return () => sc.removeEventListener("wheel", onWheel);
  }, []);

  // --- text boxes -----------------------------------------------------------

  // preview: live drag/resize; commit: save (e.g. typing pause);
  // finish: save and leave edit mode, dropping the box if it's empty
  function updateText(id: string, patch: Partial<TextBox>, mode: TextChange) {
    if (mode === "preview") {
      const next = clonePage(previewRef.current ?? data);
      const t = next.texts.find((t) => t.id === id);
      if (!t) return;
      Object.assign(t, patch);
      setPreview(next);
      return;
    }
    const dragged = previewRef.current?.texts.find((t) => t.id === id);
    const full = { ...(dragged ?? {}), ...patch, id };
    setPreview(null);
    onCommit((prev) => {
      let texts = prev.texts.map((t) => (t.id === id ? { ...t, ...full } : t));
      if (mode === "finish") {
        texts = texts.filter((t) => t.id !== id || t.content.trim());
      }
      return { ...prev, texts };
    });
  }

  const shown = preview ?? data;
  const selB = selectionBounds();

  return (
    <div
      ref={scrollRef}
      className="flex-1 overflow-auto bg-brand-lilac bg-[radial-gradient(rgba(59,48,143,0.16)_1px,transparent_1px)] [background-size:22px_22px]"
      style={{ touchAction: "none" }}
    >
      <div className="min-w-fit min-h-full flex justify-center p-8">
        <div
          ref={pageRef}
          className="relative bg-white shadow-[0_1px_0_rgba(0,0,0,0.2),0_14px_34px_rgba(59,48,143,0.25)]"
          data-page-height-units={heightUnits}
          style={{
            width: cssWidth,
            height: cssHeight,
            cursor:
              tool === "pan"
                ? "grab"
                : tool === "text"
                  ? "text"
                  : tool === "select"
                    ? "default"
                    : "crosshair",
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
        >
          <BackgroundLayer
            meta={meta}
            pxPerPt={PX_PER_PT * zoom * dpr}
            cssWidth={cssWidth}
            cssHeight={cssHeight}
          />
          {/* multiply so highlighter ink tints the PDF text under it */}
          <canvas
            ref={canvasRef}
            data-ink-layer
            className="absolute inset-0"
            style={{ width: cssWidth, height: cssHeight, mixBlendMode: "multiply" }}
          />

          {/* text boxes */}
          {shown.texts.map((t) => (
            <TextBoxView
              key={t.id}
              box={t}
              k={k}
              editing={editingText === t.id}
              selected={selectedIds.includes(t.id)}
              interactive={!readOnly && (tool === "text" || tool === "select")}
              onStartEdit={() => !readOnly && setEditingText(t.id)}
              onChange={(patch, mode) => {
                updateText(t.id, patch, mode);
                if (mode === "finish") setEditingText(null);
              }}
            />
          ))}

          {/* selection rectangle while dragging */}
          {selBox && (
            <div
              className="absolute border border-brand-magenta bg-brand-magenta/10 pointer-events-none"
              style={{
                left: Math.min(selBox.x1, selBox.x2) * k,
                top: Math.min(selBox.y1, selBox.y2) * k,
                width: Math.abs(selBox.x2 - selBox.x1) * k,
                height: Math.abs(selBox.y2 - selBox.y1) * k,
              }}
            />
          )}

          {/* committed selection bounds */}
          {selB && tool === "select" && (
            <div
              className="absolute border-2 border-brand-magenta border-dashed pointer-events-none"
              style={{
                left: (selB.minX - 5) * k,
                top: (selB.minY - 5) * k,
                width: (selB.maxX - selB.minX + 10) * k,
                height: (selB.maxY - selB.minY + 10) * k,
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function TextBoxView({
  box,
  k,
  editing,
  selected,
  interactive,
  onStartEdit,
  onChange,
}: {
  box: TextBox;
  k: number; // CSS pixels per page unit
  editing: boolean;
  selected: boolean;
  interactive: boolean;
  onStartEdit: () => void;
  onChange: (patch: Partial<TextBox>, mode: TextChange) => void;
}) {
  const dragRef = useRef<{
    mode: "move" | "resize";
    x: number;
    y: number;
    bx: number;
    by: number;
    bw: number;
    bh: number;
  } | null>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  // typed text is saved on blur and also after a typing pause, so closing
  // the tab mid-sentence doesn't lose it
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Grow the box to fit what's typed; returns the height in page units.
  function fitToContent(el: HTMLTextAreaElement) {
    el.style.height = "auto";
    const h = Math.max(box.h, Math.ceil(el.scrollHeight / k) + 4);
    el.style.height = "";
    if (wrapRef.current) wrapRef.current.style.height = `${h * k}px`;
    return h;
  }
  useEffect(() => {
    return () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!editing) return;
    const id = requestAnimationFrame(() => taRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [editing]);

  function startDrag(e: ReactPointerEvent, mode: "move" | "resize") {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    dragRef.current = {
      mode,
      x: e.clientX,
      y: e.clientY,
      bx: box.x,
      by: box.y,
      bw: box.w,
      bh: box.h,
    };
  }

  function onDrag(e: ReactPointerEvent) {
    const d = dragRef.current;
    if (!d) return;
    e.stopPropagation();
    const dx = (e.clientX - d.x) / k;
    const dy = (e.clientY - d.y) / k;
    if (d.mode === "move") {
      onChange({ x: d.bx + dx, y: d.by + dy }, "preview");
    } else {
      onChange(
        { w: Math.max(70, d.bw + dx), h: Math.max(36, d.bh + dy) },
        "preview",
      );
    }
  }

  function endDrag(e: ReactPointerEvent) {
    if (!dragRef.current) return;
    e.stopPropagation();
    dragRef.current = null;
    onChange({}, "commit");
  }

  // Same font, line height and padding as drawTextBox, so screen = export.
  const textStyle = {
    fontSize: box.fontSize * k,
    color: box.color,
    lineHeight: 1.3,
    fontFamily: "Arial, sans-serif",
    padding: TEXT_PAD * k,
  };

  return (
    <div
      ref={wrapRef}
      className={`absolute group ${
        editing || selected ? "ring-1 ring-brand-violet" : ""
      } ${interactive ? "" : "pointer-events-none"}`}
      style={{
        left: box.x * k,
        top: box.y * k,
        width: box.w * k,
        height: box.h * k,
      }}
      onPointerDown={(e) => {
        if (interactive) e.stopPropagation();
      }}
      onDoubleClick={onStartEdit}
    >
      {editing ? (
        <textarea
          ref={taRef}
          defaultValue={box.content}
          onChange={(e) => {
            const content = e.target.value;
            const h = fitToContent(e.target);
            if (typingTimer.current) clearTimeout(typingTimer.current);
            typingTimer.current = setTimeout(
              () => onChange({ content, h }, "commit"),
              TYPING_COMMIT_MS,
            );
          }}
          onBlur={(e) => {
            if (typingTimer.current) clearTimeout(typingTimer.current);
            onChange(
              { content: e.target.value, h: fitToContent(e.target) },
              "finish",
            );
          }}
          className="w-full h-full resize-none bg-transparent outline-none"
          style={textStyle}
        />
      ) : (
        <div
          className="w-full h-full whitespace-pre-wrap break-words overflow-visible"
          style={textStyle}
          onPointerDown={(e) => interactive && startDrag(e, "move")}
          onPointerMove={onDrag}
          onPointerUp={endDrag}
        >
          {box.content}
        </div>
      )}
      {interactive && !editing && (
        <div
          className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-brand-violet rounded-sm opacity-0 group-hover:opacity-100 cursor-se-resize"
          onPointerDown={(e) => startDrag(e, "resize")}
          onPointerMove={onDrag}
          onPointerUp={endDrag}
        />
      )}
    </div>
  );
}
