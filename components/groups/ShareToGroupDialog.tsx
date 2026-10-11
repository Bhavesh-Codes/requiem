"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { toast } from "sonner";

// Publish a snapshot of this notebook (or one of its PDFs) to a group.
export function ShareToGroupDialog({
  projectId,
  onClose,
}: {
  projectId: Id<"projects">;
  onClose: () => void;
}) {
  const groups = useQuery(api.groups.listMine);
  const sources = useQuery(api.sources.listForProject, { projectId });
  const submit = useMutation(api.groupItems.submit);
  const [groupId, setGroupId] = useState<string>("");
  const [what, setWhat] = useState<string>("notebook");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const active = (groups ?? []).filter((g) => g.status === "active");

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-xl p-6 max-w-md w-full shadow-lg flex flex-col gap-3">
        <h3 className="font-semibold text-zinc-900">Share to a group</h3>
        {groups !== undefined && active.length === 0 ? (
          <p className="text-sm text-zinc-500">
            You&apos;re not in any groups yet. <Link href="/groups" className="underline">Find or create one</Link>.
          </p>
        ) : (
          <>
            <label className="text-xs text-zinc-600 flex flex-col gap-1">
              Group
              <select value={groupId} onChange={(e) => setGroupId(e.target.value)} className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm">
                <option value="">Choose a group…</option>
                {active.map((g) => (
                  <option key={g._id} value={g._id}>
                    {g.name}{g.role === "member" ? " (needs approval)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-zinc-600 flex flex-col gap-1">
              What to share
              <select value={what} onChange={(e) => setWhat(e.target.value)} className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm">
                <option value="notebook">The whole notebook</option>
                {(sources ?? []).map((s) => (
                  <option key={s._id} value={s._id}>Only the PDF: {s.name}</option>
                ))}
              </select>
            </label>
            <div className="rounded-lg bg-zinc-50 border border-zinc-200 p-3 text-xs text-zinc-600 flex flex-col gap-2">
              <p>
                The group gets a <strong>read-only copy</strong> of what you share right now, including your
                handwriting and annotations on it. Later edits stay private until you share again, which updates the copy.
                Members can fork it into their own notebooks, and the group&apos;s AI can answer questions from it.
              </p>
              <label className="flex items-start gap-2 text-zinc-700">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5" />
                <span>
                  I have the right to share this material: it&apos;s my own work, or I have permission to share it.
                  Copyrighted or inappropriate content can be reported and removed.
                </span>
              </label>
            </div>
            <div className="flex justify-end gap-2 mt-1">
              <button onClick={onClose} className="rounded-lg px-3 py-1.5 text-sm border border-zinc-200 hover:bg-zinc-50">Cancel</button>
              <button
                disabled={!groupId || !agreed || busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const r = await submit({
                      groupId: groupId as Id<"groups">,
                      projectId,
                      sourceId: what === "notebook" ? undefined : (what as Id<"sources">),
                      acceptTerms: true,
                    });
                    toast.success(
                      r.status === "approved"
                        ? r.updated ? "Group copy updated" : "Shared to the group library"
                        : "Submitted. A curator will review it.",
                    );
                    onClose();
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message.replace(/^.*ConvexError: /, "").split("\n")[0] : "Couldn't share");
                    setBusy(false);
                  }
                }}
                className="rounded-lg px-3 py-1.5 text-sm bg-zinc-900 text-white hover:bg-zinc-700 disabled:opacity-40"
              >
                Share
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
