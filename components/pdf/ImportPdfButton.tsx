"use client";

import { useRef, useState } from "react";
import { useConvex, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { FileUp } from "lucide-react";
import { toast } from "sonner";
import { importPdfFile, MAX_PDF_PAGES } from "@/lib/pdf/importPdf";

// Imports a PDF into the project after `afterOrder` (or at the end).
export function ImportPdfButton({
  projectId,
  afterOrder,
  beforeOrder,
  onImported,
}: {
  projectId: Id<"projects">;
  afterOrder: string | null;
  beforeOrder: string | null;
  onImported: (firstPageId: Id<"pages">) => void;
}) {
  const convex = useConvex();
  const generateUploadUrl = useMutation(api.pages.generateUploadUrl);
  const importPdf = useMutation(api.sources.importPdf);
  const setScannedImage = useMutation(api.sources.setScannedImage);
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File) {
    setBusy(true);
    const toastId = toast.loading(`Importing ${file.name}…`);
    try {
      const result = await importPdfFile(
        file,
        afterOrder,
        beforeOrder,
        {
          generateUploadUrl: () => generateUploadUrl(),
          findReusable: (sha256) => convex.query(api.sources.findReusable, { sha256 }),
          importPdf: (args) => importPdf({ projectId, ...args }),
          setScannedImage: (_, args) => setScannedImage(args),
        },
        (message) => toast.loading(message, { id: toastId }),
      );
      toast.success(
        `Imported ${result.pageCount} page${result.pageCount === 1 ? "" : "s"}` +
          (result.scanned ? ` (${result.scanned} scanned; reading them now)` : ""),
        { id: toastId },
      );
      if (result.pageIds[0]) onImported(result.pageIds[0]);
    } catch (err) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : "Import failed", { id: toastId });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        data-testid="pdf-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void onFile(file);
        }}
      />
      <button
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        title={`Import a PDF (max 25 MB, ${MAX_PDF_PAGES} pages) after the current page`}
        className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm hover:bg-zinc-50 disabled:opacity-50"
      >
        <FileUp size={15} /> Import PDF
      </button>
    </>
  );
}
