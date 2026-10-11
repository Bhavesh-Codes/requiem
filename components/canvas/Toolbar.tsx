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

const COLORS = [
  "#1d1d1f",
  "#2563eb",
  "#dc2626",
  "#16a34a",
  "#d97706",
  "#9333ea",
];
// stroke widths in page units (page width = 1000)
const SIZES = [2.5, 5, 10];

const TOOLS: { tool: Tool; icon: React.ReactNode; label: string }[] = [
  { tool: "pen", icon: <Pen size={16} />, label: "Pen" },
  { tool: "highlighter", icon: <Highlighter size={16} />, label: "Highlighter" },
  { tool: "eraser", icon: <Eraser size={16} />, label: "Eraser" },
  { tool: "text", icon: <Type size={16} />, label: "Text" },
  { tool: "select", icon: <MousePointer2 size={16} />, label: "Select" },
  { tool: "pan", icon: <Hand size={16} />, label: "Pan" },
];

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
  const { tool, setTool, color, setColor, size, setSize, zoom, setZoom } =
    useEditorStore();

  return (
    <div className="flex items-center gap-1 rounded-xl border border-zinc-200 bg-white px-2 py-1.5 shadow-sm flex-wrap">
      {TOOLS.map((t) => (
        <button
          key={t.tool}
          title={t.label}
          aria-label={t.label}
          aria-pressed={tool === t.tool}
          onClick={() => setTool(t.tool)}
          className={`p-2 rounded-lg ${
            tool === t.tool
              ? "bg-zinc-900 text-white"
              : "text-zinc-600 hover:bg-zinc-100"
          }`}
        >
          {t.icon}
        </button>
      ))}

      <div className="w-px h-6 bg-zinc-200 mx-1" />

      {COLORS.map((c) => (
        <button
          key={c}
          onClick={() => setColor(c)}
          className={`w-5 h-5 rounded-full border-2 ${
            color === c ? "border-zinc-900 scale-110" : "border-transparent"
          }`}
          style={{ backgroundColor: c }}
          title={c}
          aria-label={`Colour ${c}`}
        />
      ))}
      <input
        type="color"
        value={color}
        onChange={(e) => setColor(e.target.value)}
        className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
        title="Custom colour"
        aria-label="Custom colour"
      />

      <div className="w-px h-6 bg-zinc-200 mx-1" />

      {SIZES.map((s) => (
        <button
          key={s}
          onClick={() => setSize(s)}
          title={`${s}px`}
          aria-label={`Stroke size ${s}px`}
          className={`w-7 h-7 rounded-lg flex items-center justify-center ${
            size === s ? "bg-zinc-200" : "hover:bg-zinc-100"
          }`}
        >
          <span
            className="rounded-full bg-zinc-800"
            style={{ width: s / 1.2 + 2, height: s / 1.2 + 2 }}
          />
        </button>
      ))}
      <input
        type="range"
        min={1}
        max={30}
        step={0.5}
        value={size}
        onChange={(e) => setSize(Number(e.target.value))}
        className="w-20 accent-zinc-900"
        title="Stroke size"
        aria-label="Stroke size"
      />

      <div className="w-px h-6 bg-zinc-200 mx-1" />

      <button
        onClick={onUndo}
        disabled={!canUndo}
        title="Undo (Ctrl+Z)"
        aria-label="Undo"
        className="p-2 rounded-lg text-zinc-600 hover:bg-zinc-100 disabled:opacity-30"
      >
        <Undo2 size={16} />
      </button>
      <button
        onClick={onRedo}
        disabled={!canRedo}
        title="Redo (Ctrl+Shift+Z)"
        aria-label="Redo"
        className="p-2 rounded-lg text-zinc-600 hover:bg-zinc-100 disabled:opacity-30"
      >
        <Redo2 size={16} />
      </button>

      <div className="w-px h-6 bg-zinc-200 mx-1" />

      <button
        onClick={() => setZoom(zoom - 0.1)}
        title="Zoom out"
        aria-label="Zoom out"
        className="p-2 rounded-lg text-zinc-600 hover:bg-zinc-100"
      >
        <ZoomOut size={16} />
      </button>
      <span className="text-xs text-zinc-500 w-10 text-center">
        {Math.round(zoom * 100)}%
      </span>
      <button
        onClick={() => setZoom(zoom + 0.1)}
        title="Zoom in"
        aria-label="Zoom in"
        className="p-2 rounded-lg text-zinc-600 hover:bg-zinc-100"
      >
        <ZoomIn size={16} />
      </button>
    </div>
  );
}
