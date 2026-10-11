"use client";

import { ReactNode, useEffect } from "react";
import { Authenticated, Unauthenticated, AuthLoading } from "convex/react";
import { useRouter } from "next/navigation";
import { Loading } from "@/components/ui/kit";

function RedirectToSignIn() {
  const router = useRouter();
  useEffect(() => {
    // come back here (e.g. an invite link) after signing in
    const next = window.location.pathname + window.location.search;
    router.replace(`/sign-in?next=${encodeURIComponent(next)}`);
  }, [router]);
  return null;
}

// Client-side protected-route wrapper.
export function AuthGate({ children }: { children: ReactNode }) {
  return (
    <>
      <AuthLoading>
        <Loading />
      </AuthLoading>
      <Unauthenticated>
        <RedirectToSignIn />
      </Unauthenticated>
      <Authenticated>{children}</Authenticated>
    </>
  );
}
