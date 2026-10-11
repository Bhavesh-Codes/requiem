import { jsPDF } from "jspdf";
import { PageData, PageMeta } from "../types";
import { renderFullPage } from "../canvas/engine";

// Render scale: pixels per PDF point (2.5 ≈ 180 dpi).
const EXPORT_PX_PER_PT = 2.5;

// Export pages in order: background (PDF page / paper) + ink, each page at
// its own size, so annotations land exactly where they were drawn.
export async function exportProjectPdf(
  pages: { meta: PageMeta; data: PageData }[],
  title: string,
  onProgress?: (done: number, total: number) => void,
) {
  let pdf: jsPDF | null = null;
  for (let i = 0; i < pages.length; i++) {
    const { meta, data } = pages[i];
    const w = meta.width;
    const h = meta.height;
    const orientation = w > h ? "landscape" : "portrait";
    if (!pdf) pdf = new jsPDF({ unit: "pt", format: [w, h], orientation });
    else pdf.addPage([w, h], orientation);
    const canvas = await renderFullPage(meta, data, EXPORT_PX_PER_PT);
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.88), "JPEG", 0, 0, w, h);
    onProgress?.(i + 1, pages.length);
    // let the UI breathe on large projects
    await new Promise((r) => setTimeout(r, 0));
  }
  pdf?.save(`${title || "notes"}.pdf`);
}
