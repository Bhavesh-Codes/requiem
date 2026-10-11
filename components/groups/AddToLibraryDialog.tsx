"use client";

import { useRef, useState } from "react";
import { useConvex, useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { importPdfFile, MAX_PDF_PAGES } from "@/lib/pdf/importPdf";
import { imagesToPdf } from "@/lib/pdf/imagesToPdf";
import { FileUp, NotebookPen, X, Loader2 } from "lucide-react";
import { toast } from "sonner";

const ACCEPT = "application/pdf,.pdf,image/png,image/jpeg,image/webp,.txt,.md,.markdown,text/plain,text/markdown";
const MAX_TEXT_BYTES = 2 * 1024 * 1024;

type Kind = "pdf" | "image" | "text";

function kindOf(file: File): Kind | null {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return "pdf";
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("text/") || /\.(txt|md|markdown)$/i.test(file.name)) return "text";
  return null;
}

function errText(err: unknown) {
  if (err && typeof err === "object" && "data" in err && typeof err.data === "string") return err.data;
  return err instanceof Error ? err.message.replace(/^.*ConvexError: /, "").split("\n")[0] : "Something went wrong";
}

function Terms({ agreed, setAgreed }: { agreed: boolean; setAgreed: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-2 rounded-lg bg-zinc-50 border border-zinc-200 p-3 text-xs text-zinc-700">
      <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5" />
      <span>
        I have the right to share this: it&apos;s my own work, or I have permission to share it. Copyrighted or
        inappropriate material can be reported and removed.
      </span>
    </label>
  );
}

// Upload files straight into the group, or share something from my notebooks.
export function AddToLibraryDialog({
  groupId,
  canPublish,
  onClose,
}: {
  groupId: Id<"groups">;
  canPublish: boolean;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"upload" | "notebook">("upload");
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-xl w-full max-w-lg shadow-lg flex flex-col max-h-[90vh]">
        <div className="flex items-center gap-2 px-5 pt-4">
          <h3 className="font-semibold text-zinc-900 flex-1">Add to the library</h3>
          <button onClick={onClose} aria-label="Close" className="text-zinc-400 hover:text-zinc-900"><X size={18} /></button>
        </div>
        <div className="flex gap-1 px-5 pt-3" role="tablist">
          {([["upload", "Upload a file", FileUp], ["notebook", "From my notebooks", NotebookPen]] as const).map(([key, label, Icon]) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm ${tab === key ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"}`}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
        <div className="px-5 py-4 overflow-y-auto">
          {!canPublish && (
            <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              A curator reviews what members add before it appears in the library. Curators publish straight away;
              you can ask to become one on the Members tab.
            </p>
          )}
          {tab === "upload" ? (
            <UploadForm groupId={groupId} canPublish={canPublish} onDone={onClose} />
          ) : (
            <FromNotebook groupId={groupId} canPublish={canPublish} onDone={onClose} />
          )}
        </div>
      </div>
    </div>
  );
}

function UploadForm({ groupId, canPublish, onDone }: { groupId: Id<"groups">; canPublish: boolean; onDone: () => void }) {
  const convex = useConvex();
  const generateUploadUrl = useMutation(api.pages.generateUploadUrl);
  const uploadPdf = useMutation(api.groupItems.uploadPdf);
  const setScannedImage = useMutation(api.groupItems.setScannedImage);
  const uploadText = useMutation(api.groupItems.uploadText);
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  const kinds = new Set(files.map(kindOf));
  const kind: Kind | null = kinds.size === 1 ? [...kinds][0] : null;
  const problem =
    files.length === 0
      ? null
      : kinds.has(null)
        ? "Only PDFs, images (PNG, JPG, WebP) and text or Markdown files can be added."
        : kinds.size > 1
          ? "Add one kind of file at a time (several images can go together)."
          : kind !== "image" && files.length > 1
            ? "Add one PDF or text file at a time. Several images are combined into one item."
            : null;

  function pick(list: FileList | null) {
    const picked = [...(list ?? [])];
    setFiles(picked);
    if (picked[0] && !title) setTitle(picked[0].name.replace(/\.[^.]+$/, ""));
  }

  async function onUpload() {
    if (!kind || problem) return;
    const name = title.trim() || files[0].name.replace(/\.[^.]+$/, "");
    try {
      let status: "approved" | "pending";
      if (kind === "text") {
        if (files[0].size > MAX_TEXT_BYTES) throw new Error("Text files can be at most 2 MB.");
        setProgress("Uploading…");
        status = (await uploadText({ groupId, title: name, text: await files[0].text(), acceptTerms: true })).status;
      } else {
        let pdf = files[0];
        if (kind === "image") {
          setProgress(`Preparing ${files.length} image${files.length === 1 ? "" : "s"}…`);
          pdf = await imagesToPdf(files, name);
        }
        const result = await importPdfFile(pdf, null, null, {
          generateUploadUrl: () => generateUploadUrl(),
          findReusable: (sha256) => convex.query(api.sources.findReusable, { sha256 }),
          importPdf: (file) => uploadPdf({ groupId, title: name, kind, file, acceptTerms: true }),
          setScannedImage: (r, args) => setScannedImage({ itemId: r.itemId, ...args }),
        }, setProgress);
        status = result.status;
      }
      toast.success(
        status === "approved"
          ? "Added to the library. The group AI will be able to answer from it shortly."
          : "Submitted. A curator will review it.",
      );
      onDone();
    } catch (err) {
      console.error(err);
      toast.error(errText(err));
      setProgress(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT}
        className="hidden"
        data-testid="group-file-input"
        onChange={(e) => {
          pick(e.target.files);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          pick(e.dataTransfer.files);
        }}
        className="rounded-xl border-2 border-dashed border-zinc-300 px-4 py-6 text-center text-sm text-zinc-600 hover:border-zinc-400 hover:bg-zinc-50"
      >
        {files.length === 0 ? (
          <>
            <FileUp size={20} className="mx-auto mb-1 text-zinc-400" />
            Choose or drop a PDF, photos of notes, or a text file
            <span className="block text-xs text-zinc-400 mt-1">PDF up to 25 MB and {MAX_PDF_PAGES} pages</span>
          </>
        ) : (
          <span className="text-zinc-800">{files.length === 1 ? files[0].name : `${files.length} images, combined into one item`}</span>
        )}
      </button>
      {problem && <p className="text-xs text-red-600">{problem}</p>}
      <label className="text-xs text-zinc-600 flex flex-col gap-1">
        Title
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. DBMS Unit 3 slides" className="rounded-lg border border-zinc-300 px-3 py-2 text-sm" />
      </label>
      <Terms agreed={agreed} setAgreed={setAgreed} />
      <div className="flex items-center justify-end gap-2">
        {progress && <span className="flex-1 flex items-center gap-1.5 text-xs text-zinc-500"><Loader2 size={12} className="animate-spin" /> {progress}</span>}
        <button
          disabled={!kind || !!problem || !agreed || progress !== null}
          onClick={() => void onUpload()}
          className="rounded-lg px-3 py-1.5 text-sm bg-zinc-900 text-white hover:bg-zinc-700 disabled:opacity-40"
        >
          {canPublish ? "Add to library" : "Submit for review"}
        </button>
      </div>
    </div>
  );
}

function FromNotebook({ groupId, canPublish, onDone }: { groupId: Id<"groups">; canPublish: boolean; onDone: () => void }) {
  const projects = useQuery(api.projects.list);
  const [projectId, setProjectId] = useState<Id<"projects"> | "">("");
  const sources = useQuery(api.sources.listForProject, projectId ? { projectId } : "skip");
  const submit = useMutation(api.groupItems.submit);
  const [what, setWhat] = useState("notebook");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <label className="text-xs text-zinc-600 flex flex-col gap-1">
        Notebook
        <select
          value={projectId}
          onChange={(e) => {
            setProjectId(e.target.value as Id<"projects">);
            setWhat("notebook");
          }}
          className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm"
        >
          <option value="">{projects === undefined ? "Loading…" : "Choose a notebook…"}</option>
          {(projects ?? []).map((p) => (
            <option key={p._id} value={p._id}>{p.title} ({p.pageCount} page{p.pageCount === 1 ? "" : "s"})</option>
          ))}
        </select>
      </label>
      {projectId && (
        <label className="text-xs text-zinc-600 flex flex-col gap-1">
          What to share
          <select value={what} onChange={(e) => setWhat(e.target.value)} className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm">
            <option value="notebook">The whole notebook, with my handwriting</option>
            {(sources ?? []).map((s) => (
              <option key={s._id} value={s._id}>Only the PDF: {s.name}</option>
            ))}
          </select>
        </label>
      )}
      <p className="text-xs text-zinc-500">
        The group gets a read-only copy of it as it is now. Later edits stay private until you share it again,
        which updates the group&apos;s copy.
      </p>
      <Terms agreed={agreed} setAgreed={setAgreed} />
      <div className="flex justify-end">
        <button
          disabled={!projectId || !agreed || busy}
          onClick={async () => {
            if (!projectId) return;
            setBusy(true);
            try {
              const r = await submit({
                groupId,
                projectId,
                sourceId: what === "notebook" ? undefined : (what as Id<"sources">),
                acceptTerms: true,
              });
              toast.success(
                r.status === "approved"
                  ? r.updated ? "The group's copy was updated" : "Added to the library"
                  : "Submitted. A curator will review it.",
              );
              onDone();
            } catch (err) {
              toast.error(errText(err));
              setBusy(false);
            }
          }}
          className="rounded-lg px-3 py-1.5 text-sm bg-zinc-900 text-white hover:bg-zinc-700 disabled:opacity-40"
        >
          {canPublish ? "Add to library" : "Submit for review"}
        </button>
      </div>
    </div>
  );
}
