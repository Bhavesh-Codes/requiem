export type Tool =
  | "pen"
  | "highlighter"
  | "eraser"
  | "text"
  | "select"
  | "pan";

export interface Stroke {
  id: string;
  tool: "pen" | "highlighter";
  color: string;
  size: number;
  points: [number, number, number][]; // x, y, pressure
}

export interface TextBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  content: string;
  fontSize: number;
  color: string;
}

export interface PageData {
  strokes: Stroke[];
  texts: TextBox[];
}

// A4 ratio page in page-space units
export const PAGE_W = 840;
export const PAGE_H = 1188;

export const EMPTY_PAGE: PageData = { strokes: [], texts: [] };

export function clonePage(d: PageData): PageData {
  return JSON.parse(JSON.stringify(d));
}
