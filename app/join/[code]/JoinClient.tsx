"use client";

import { use, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { AuthGate } from "@/components/AuthGate";
import { AppLogo, Button, Loading, buttonClass } from "@/components/ui/kit";
import { Users } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";

function Join({ code }: { code: string }) {
  const router = useRouter();
  const group = useQuery(api.groups.preview, { inviteCode: code });
  const join = useMutation(api.groups.joinWithCode);
  const [busy, setBusy] = useState(false);
  if (group === undefined) return <Loading />;
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-brand-paper p-4">
      <AppLogo />
      <div className="w-full max-w-sm rounded-3xl border-2 border-black bg-white p-8 text-center shadow-pop">
        {group === null ? (
          <>
            <h1 className="font-display text-3xl tracking-tight">Link expired</h1>
            <p className="mt-2 text-sm font-medium text-black/65">This invite link isn&apos;t valid anymore.</p>
            <Link href="/groups" className={buttonClass("outline", "md", "mt-6")}>
              Browse groups
            </Link>
          </>
        ) : (
          <>
            <p className="text-sm font-bold uppercase tracking-wide text-black/55">You&apos;re invited to join</p>
            <h1 className="mt-1 font-display text-4xl leading-tight tracking-tight">{group.name}</h1>
            <p className="mt-2 text-sm font-medium text-black/65">{group.description}</p>
            <p className="mt-3 flex items-center justify-center gap-1 text-xs font-bold text-black/60">
              <Users size={13} /> {group.memberCount} members
            </p>
            <Button
              variant="accent"
              size="lg"
              className="mt-6 w-full"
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
            >
              {group.myStatus === "active" ? "Open group" : "Join group"}
            </Button>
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
