"use client";

import { use, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { AuthGate } from "@/components/AuthGate";
import { Users } from "lucide-react";
import { toast } from "sonner";

function Join({ code }: { code: string }) {
  const router = useRouter();
  const group = useQuery(api.groups.preview, { inviteCode: code });
  const join = useMutation(api.groups.joinWithCode);
  const [busy, setBusy] = useState(false);
  if (group === undefined) return <div className="min-h-screen flex items-center justify-center text-zinc-400">Loading…</div>;
  return (
    <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-sm border border-zinc-200 text-center">
        {group === null ? (
          <p className="text-zinc-600">This invite link isn&apos;t valid anymore.</p>
        ) : (
          <>
            <p className="text-sm text-zinc-500">You&apos;re invited to join</p>
            <h1 className="text-xl font-semibold text-zinc-900 mt-1">{group.name}</h1>
            <p className="text-sm text-zinc-500 mt-2">{group.description}</p>
            <p className="text-xs text-zinc-400 mt-2 flex items-center justify-center gap-1"><Users size={12} /> {group.memberCount} members</p>
            <button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const id = await join({ inviteCode: code });
                  router.replace(`/groups/${id}`);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Couldn't join");
                  setBusy(false);
                }
              }}
              className="mt-6 w-full rounded-lg bg-zinc-900 py-2 text-sm text-white hover:bg-zinc-700 disabled:opacity-50"
            >
              {group.myStatus === "active" ? "Open group" : "Join group"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function JoinClient({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  return (
    <AuthGate>
      <Join code={code} />
    </AuthGate>
  );
}
