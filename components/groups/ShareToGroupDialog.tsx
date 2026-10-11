"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { toast } from "sonner";
import { Button, Dialog, selectClass } from "@/components/ui/kit";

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
    <Dialog title="Share to a group" width="max-w-md" onClose={onClose}>
      <div className="flex flex-col gap-3">
        {groups !== undefined && active.length === 0 ? (
          <p className="text-sm font-medium text-black/70">
            You&apos;re not in any groups yet.{" "}
            <Link href="/groups" className="font-bold underline">
              Find or create one
            </Link>
            .
          </p>
        ) : (
          <>
            <label className="flex flex-col gap-1 text-xs font-bold">
              Group
              <select value={groupId} onChange={(e) => setGroupId(e.target.value)} className={selectClass}>
                <option value="">Choose a group…</option>
                {active.map((g) => (
                  <option key={g._id} value={g._id}>
                    {g.name}{g.role === "member" ? " (needs approval)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold">
              What to share
              <select value={what} onChange={(e) => setWhat(e.target.value)} className={selectClass}>
                <option value="notebook">The whole notebook</option>
                {(sources ?? []).map((s) => (
                  <option key={s._id} value={s._id}>Only the PDF: {s.name}</option>
                ))}
              </select>
            </label>
            <div className="flex flex-col gap-2 rounded-2xl bg-brand-paper p-3 text-xs font-medium text-black/75">
              <p>
                The group gets a <strong>read-only copy</strong> of what you share right now, including your
                handwriting and annotations on it. Later edits stay private until you share again, which updates the copy.
                Members can fork it into their own notebooks, and the group&apos;s AI can answer questions from it.
              </p>
              <label className="flex items-start gap-2 text-black">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 accent-brand-magenta" />
                <span>
                  I have the right to share this material: it&apos;s my own work, or I have permission to share it.
                  Copyrighted or inappropriate content can be reported and removed.
                </span>
              </label>
            </div>
            <div className="mt-1 flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button
                variant="accent"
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
              >
                Share
              </Button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
