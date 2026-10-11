import { create } from "zustand";
import { Tool } from "@/lib/types";

interface EditorState {
  tool: Tool;
  color: string;
  size: number;
  zoom: number;
  selectedIds: string[]; // stroke + text ids selected with the select tool
  setTool: (tool: Tool) => void;
  setColor: (color: string) => void;
  setSize: (size: number) => void;
  setZoom: (zoom: number) => void;
  setSelectedIds: (ids: string[]) => void;
}

export const useEditorStore = create<EditorState>((set) => ({
  tool: "pen",
  color: "#1d1d1f",
  size: 5, // page units (page width = 1000)
  zoom: 0.8,
  selectedIds: [],
  setTool: (tool) => set({ tool, selectedIds: [] }),
  setColor: (color) => set({ color }),
  setSize: (size) => set({ size }),
  setZoom: (zoom) => set({ zoom: Math.min(3, Math.max(0.25, zoom)) }),
  setSelectedIds: (selectedIds) => set({ selectedIds }),
}));
