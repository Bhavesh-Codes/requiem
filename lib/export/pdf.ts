import { jsPDF } from "jspdf";
import { PageData } from "../types";
import { renderPage } from "../canvas/engine";

// Export pages (in order) to an A4 PDF named after the project.
export async function exportProjectPdf(
  pages: PageData[],
  title: string,
  onProgress?: (done: number, total: number) => void,
) {
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const canvas = document.createElement("canvas");
  for (let i = 0; i < pages.length; i++) {
    renderPage(canvas, pages[i], 2.5); // 2.5x for crisp output
    const img = canvas.toDataURL("image/jpeg", 0.85);
    if (i > 0) pdf.addPage();
    pdf.addImage(img, "JPEG", 0, 0, 210, 297);
    onProgress?.(i + 1, pages.length);
    // let the UI breathe on large projects
    await new Promise((r) => setTimeout(r, 0));
  }
  pdf.save(`${title || "notes"}.pdf`);
}
