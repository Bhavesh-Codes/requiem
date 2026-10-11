"use client";

import { useEditorStore } from "@/stores/editorStore";
import {
  Pen,
  Highlighter,
  Eraser,
  Type,
  MousePointer2,
  Hand,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Tool } from "@/lib/types";
import { cx } from "@/components/ui/kit";

// ink colours stay readable on white paper; the first is near-black
const COLORS = ["#1d1d1f", "#2b3a9f", "#ff008c", "#16a34a", "#f9a220", "#3b308f"];
// stroke widths in page units (page width = 1000)
const SIZES = [2.5, 5, 10];

const TOOLS: { tool: Tool; icon: React.ReactNode; label: string; key: string }[] = [
  { tool: "pen", icon: <Pen size={16} />, label: "Pen", key: "P" },
  { tool: "highlighter", icon: <Highlighter size={16} />, label: "Highlighter", key: "H" },
  { tool: "eraser", icon: <Eraser size={16} />, label: "Eraser", key: "E" },
  { tool: "text", icon: <Type size={16} />, label: "Text", key: "T" },
  { tool: "select", icon: <MousePointer2 size={16} />, label: "Select", key: "V" },
  { tool: "pan", icon: <Hand size={16} />, label: "Pan", key: "G" },
];

const iconBtn =
  "grid size-9 place-items-center rounded-full text-black transition-colors hover:bg-brand-pale-yellow disabled:pointer-events-none disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-black";

const Divider = () => <div className="mx-1 h-6 w-0.5 shrink-0 rounded bg-black/15" />;

export function Toolbar({
  onUndo,
  onRedo,
  canUndo,
  canRedo,
}: {
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}) {
  const { tool, setTool, color, setColor, size, setSize, zoom, setZoom } = useEditorStore();

  return (
    <div
      className="flex flex-wrap items-center gap-0.5 rounded-3xl border-2 border-black bg-white px-2 py-1 shadow-pop-black"
      role="toolbar"
      aria-label="Drawing tools"
    >
      {TOOLS.map((t) => (
        <button
          key={t.tool}
          title={`${t.label} (${t.key})`}
          aria-label={t.label}
          aria-pressed={tool === t.tool}
          onClick={() => setTool(t.tool)}
          className={cx(iconBtn, tool === t.tool && "bg-black text-white hover:bg-brand-violet")}
        >
          {t.icon}
        </button>
      ))}

      <Divider />

      <div className="flex items-center gap-1.5 px-1">
        {COLORS.map((c) => (
          <button
            key={c}
            onClick={() => setColor(c)}
            className={cx(
              "size-5 rounded-full border-2 transition-transform hover:scale-110",
              color === c ? "border-white outline-2 outline-black" : "border-black/15",
            )}
            style={{ backgroundColor: c }}
            title={c}
            aria-label={`Colour ${c}`}
            aria-pressed={color === c}
          />
        ))}
        <input
          type="color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          className="size-6 cursor-pointer rounded-full border-0 bg-transparent p-0"
          title="Custom colour"
          aria-label="Custom colour"
        />
      </div>

      <Divider />

      {SIZES.map((s) => (
        <button
          key={s}
          onClick={() => setSize(s)}
          title={`${s}px`}
          aria-label={`Stroke size ${s}px`}
          aria-pressed={size === s}
          className={cx(iconBtn, "size-8", size === s && "bg-brand-pale-yellow")}
        >
          <span className="rounded-full bg-black" style={{ width: s / 1.2 + 2, height: s / 1.2 + 2 }} />
        </button>
      ))}
      <input
        type="range"
        min={1}
        max={30}
        step={0.5}
        value={size}
        onChange={(e) => setSize(Number(e.target.value))}
        className="mx-1 w-20 accent-brand-magenta"
        title="Stroke size"
        aria-label="Stroke size"
      />

      <Divider />

      <button onClick={onUndo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo" className={iconBtn}>
        <Undo2 size={16} />
      </button>
      <button onClick={onRedo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo" className={iconBtn}>
        <Redo2 size={16} />
      </button>

      <Divider />

      <button onClick={() => setZoom(zoom - 0.1)} title="Zoom out" aria-label="Zoom out" className={iconBtn}>
        <ZoomOut size={16} />
      </button>
      <span className="w-11 text-center text-xs font-bold tabular-nums">{Math.round(zoom * 100)}%</span>
      <button onClick={() => setZoom(zoom + 0.1)} title="Zoom in" aria-label="Zoom in" className={iconBtn}>
        <ZoomIn size={16} />
      </button>
    </div>
  );
}
