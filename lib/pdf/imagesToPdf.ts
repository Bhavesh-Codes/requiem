// Photos (of notes, slides, a textbook page) become one PDF with a page per
// image, so they import like any scanned PDF and the AI reads them by OCR.

const MAX_SIDE = 2000; // px; keeps the PDF small without hurting OCR
const PAGE_WIDTH = 595; // pt (A4 width); height follows the image

async function loadImage(file: File) {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Couldn't read ${file.name} as an image.`));
      img.src = url;
    });
  } finally {
    // the decoded image stays usable after the object URL is released
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export async function imagesToPdf(files: File[], name: string): Promise<File> {
  const { jsPDF } = await import("jspdf");
  let doc: InstanceType<typeof jsPDF> | null = null;
  for (const file of files) {
    const img = await loadImage(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#ffffff"; // transparent PNGs get a white page
    g.fillRect(0, 0, w, h);
    g.drawImage(img, 0, 0, w, h);
    const jpeg = canvas.toDataURL("image/jpeg", 0.88);

    const size: [number, number] = [PAGE_WIDTH, (PAGE_WIDTH * h) / w];
    const orientation = size[0] > size[1] ? "landscape" : "portrait";
    if (!doc) doc = new jsPDF({ unit: "pt", format: size, orientation });
    else doc.addPage(size, orientation);
    doc.addImage(jpeg, "JPEG", 0, 0, size[0], size[1]);
  }
  if (!doc) throw new Error("Pick at least one image.");
  const bytes = doc.output("arraybuffer");
  return new File([bytes], `${name.replace(/\.pdf$/i, "")}.pdf`, { type: "application/pdf" });
}
