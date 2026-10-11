export {
  REF_W,
  A4,
  emptyPage,
  pageHeightUnits,
  upgradePageData,
  type Stroke,
  type TextBox,
  type PageData,
  type Background,
  type Template,
} from "@/convex/lib/pageData";
import type { PageData } from "@/convex/lib/pageData";

export type Tool =
  | "pen"
  | "highlighter"
  | "eraser"
  | "text"
  | "select"
  | "pan";

// What the editor needs to know about a page's geometry and background.
export interface PageMeta {
  width: number; // PDF points
  height: number;
  background: "blank" | "pdf";
  template?: "ruled" | "grid" | "dotted";
  sourceUrl?: string | null; // the PDF file, for pdf backgrounds
  sourcePageIndex?: number;
  sourceHash?: string;
}

// CSS pixels per PDF point at 100% zoom.
export const PX_PER_PT = 96 / 72;

export function clonePage(d: PageData): PageData {
  return JSON.parse(JSON.stringify(d));
}
