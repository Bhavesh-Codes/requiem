"use client";

import {
  useRef,
  useEffect,
  useState,
  useCallback,
  PointerEvent as ReactPointerEvent,
} from "react";
import { PageData, Stroke, TextBox, PAGE_W, PAGE_H, clonePage } from "@/lib/types";
import {
  drawStroke,
  hitStroke,
  strokeBounds,
  simplifyPoints,
} from "@/lib/canvas/engine";
import { useEditorStore } from "@/stores/editorStore";

let idCounter = 0;
function newId(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}_${(idCounter++).toString(36)}`;
}

interface Props {
  data: PageData;
  // completed operation -> history + autosave; updaters apply to the latest state
  onCommit: (update: PageData | ((prev: PageData) => PageData)) => void;
}

type SelBox = { x1: number; y1: number; x2: number; y2: number } | null;

export function CanvasBoard({ data, onCommit }: Props) {
  const { tool, color, size, zoom, selectedIds, setSelectedIds } =
    useEditorStore();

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

  // --- rendering ------------------------------------------------------------

  const rebuildCache = useCallback(() => {
    if (!cacheRef.current) cacheRef.current = document.createElement("canvas");
    const cache = cacheRef.current;
    cache.width = Math.round(PAGE_W * zoom * dpr);
    cache.height = Math.round(PAGE_H * zoom * dpr);
    const ctx = cache.getContext("2d")!;
    ctx.scale(zoom * dpr, zoom * dpr);
    for (const s of data.strokes) {
      if (!erased.current.has(s.id)) drawStroke(ctx, s);
    }
  }, [data, zoom, dpr]);

  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !cacheRef.current) return;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(cacheRef.current, 0, 0);
    if (liveStroke.current) {
      ctx.scale(zoom * dpr, zoom * dpr);
      drawStroke(ctx, liveStroke.current);
    }
  }, [zoom, dpr]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = Math.round(PAGE_W * zoom * dpr);
    canvas.height = Math.round(PAGE_H * zoom * dpr);
    rebuildCache();
    paint();
  }, [data, zoom, dpr, rebuildCache, paint]);

  // --- helpers --------------------------------------------------------------

  function pagePoint(e: ReactPointerEvent): [number, number] {
    const rect = pageRef.current!.getBoundingClientRect();
    return [(e.clientX - rect.left) / zoom, (e.clientY - rect.top) / zoom];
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
        size: tool === "highlighter" ? Math.max(size * 3, 14) : size,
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
        w: 240,
        h: 60,
        content: "",
        fontSize: 18,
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
      if (!erased.current.has(s.id) && hitStroke(s, x, y, 8)) {
        erased.current.add(s.id);
        changed = true;
      }
    }
    if (changed) {
      rebuildCache();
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

  function rebuildCacheFrom(d: PageData) {
    if (!cacheRef.current) return;
    const cache = cacheRef.current;
    const ctx = cache.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cache.width, cache.height);
    ctx.scale(zoom * dpr, zoom * dpr);
    for (const s of d.strokes) drawStroke(ctx, s);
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
          strokes: prev.strokes.filter((s) => !ids.has(s.id)),
          texts: prev.texts.filter((t) => !ids.has(t.id)),
        }));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedIds, editingText, onCommit, setSelectedIds]);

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

  function updateText(id: string, patch: Partial<TextBox>, commit: boolean) {
    const next = clonePage(previewRef.current ?? data);
    const t = next.texts.find((t) => t.id === id);
    if (!t) return;
    Object.assign(t, patch);
    if (commit) {
      // drop empty text boxes on blur
      if (!t.content.trim()) next.texts = next.texts.filter((x) => x.id !== id);
      setPreview(null);
      onCommit(next);
    } else {
      setPreview(next);
    }
  }

  const shown = preview ?? data;
  const selB = selectionBounds();

  return (
    <div
      ref={scrollRef}
      className="flex-1 overflow-auto bg-zinc-100"
      style={{ touchAction: "none" }}
    >
      <div className="min-w-fit min-h-full flex justify-center p-8">
        <div
          ref={pageRef}
          className="relative bg-white shadow-md"
          style={{
            width: PAGE_W * zoom,
            height: PAGE_H * zoom,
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
          <canvas
            ref={canvasRef}
            className="absolute inset-0"
            style={{ width: PAGE_W * zoom, height: PAGE_H * zoom }}
          />

          {/* text boxes */}
          {shown.texts.map((t) => (
            <TextBoxView
              key={t.id}
              box={t}
              zoom={zoom}
              editing={editingText === t.id}
              selected={selectedIds.includes(t.id)}
              interactive={tool === "text" || tool === "select"}
              onStartEdit={() => setEditingText(t.id)}
              onChange={(patch, commit) => {
                updateText(t.id, patch, commit);
                if (commit) setEditingText(null);
              }}
            />
          ))}

          {/* selection rectangle while dragging */}
          {selBox && (
            <div
              className="absolute border border-blue-500 bg-blue-500/10 pointer-events-none"
              style={{
                left: Math.min(selBox.x1, selBox.x2) * zoom,
                top: Math.min(selBox.y1, selBox.y2) * zoom,
                width: Math.abs(selBox.x2 - selBox.x1) * zoom,
                height: Math.abs(selBox.y2 - selBox.y1) * zoom,
              }}
            />
          )}

          {/* committed selection bounds */}
          {selB && tool === "select" && (
            <div
              className="absolute border-2 border-blue-500 border-dashed pointer-events-none"
              style={{
                left: (selB.minX - 4) * zoom,
                top: (selB.minY - 4) * zoom,
                width: (selB.maxX - selB.minX + 8) * zoom,
                height: (selB.maxY - selB.minY + 8) * zoom,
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
  zoom,
  editing,
  selected,
  interactive,
  onStartEdit,
  onChange,
}: {
  box: TextBox;
  zoom: number;
  editing: boolean;
  selected: boolean;
  interactive: boolean;
  onStartEdit: () => void;
  onChange: (patch: Partial<TextBox>, commit: boolean) => void;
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
    const dx = (e.clientX - d.x) / zoom;
    const dy = (e.clientY - d.y) / zoom;
    if (d.mode === "move") {
      onChange({ x: d.bx + dx, y: d.by + dy }, false);
    } else {
      onChange(
        { w: Math.max(60, d.bw + dx), h: Math.max(30, d.bh + dy) },
        false,
      );
    }
  }

  function endDrag(e: ReactPointerEvent) {
    if (!dragRef.current) return;
    e.stopPropagation();
    dragRef.current = null;
    onChange({}, true);
  }

  return (
    <div
      className={`absolute group ${
        editing || selected ? "ring-1 ring-blue-400" : ""
      } ${interactive ? "" : "pointer-events-none"}`}
      style={{
        left: box.x * zoom,
        top: box.y * zoom,
        width: box.w * zoom,
        height: box.h * zoom,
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
          onBlur={(e) => onChange({ content: e.target.value }, true)}
          className="w-full h-full resize-none bg-transparent outline-none p-1"
          style={{
            fontSize: box.fontSize * zoom,
            color: box.color,
            lineHeight: 1.3,
            fontFamily: "Arial, sans-serif",
          }}
        />
      ) : (
        <div
          className="w-full h-full whitespace-pre-wrap break-words p-1 overflow-hidden"
          style={{
            fontSize: box.fontSize * zoom,
            color: box.color,
            lineHeight: 1.3,
            fontFamily: "Arial, sans-serif",
          }}
          onPointerDown={(e) => interactive && startDrag(e, "move")}
          onPointerMove={onDrag}
          onPointerUp={endDrag}
        >
          {box.content}
        </div>
      )}
      {interactive && !editing && (
        <div
          className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-blue-500 rounded-sm opacity-0 group-hover:opacity-100 cursor-se-resize"
          onPointerDown={(e) => startDrag(e, "resize")}
          onPointerMove={onDrag}
          onPointerUp={endDrag}
        />
      )}
    </div>
  );
}
