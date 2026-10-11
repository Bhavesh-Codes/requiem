"use client";

import Link from "next/link";
import { Authenticated, Unauthenticated, AuthLoading } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { PenLine, Sparkles, FileDown } from "lucide-react";

function RedirectToDashboard() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/dashboard");
  }, [router]);
  return null;
}

export default function Home() {
  return (
    <div className="min-h-screen bg-zinc-50 flex flex-col">
      <Authenticated>
        <RedirectToDashboard />
      </Authenticated>
      <AuthLoading>
        <div className="flex-1 flex items-center justify-center text-zinc-400">
          Loading…
        </div>
      </AuthLoading>
      <Unauthenticated>
        <main className="flex-1 flex flex-col items-center justify-center gap-8 px-6 text-center">
          <h1 className="text-5xl font-bold tracking-tight text-zinc-900">
            Requiem
          </h1>
          <p className="max-w-xl text-lg text-zinc-600">
            A study notebook where you write and draw your notes — and an AI
            that answers only from what <em>you</em> wrote, with page
            citations.
          </p>
          <div className="flex gap-10 text-zinc-500 text-sm">
            <span className="flex items-center gap-2">
              <PenLine size={16} /> Canvas notes
            </span>
            <span className="flex items-center gap-2">
              <Sparkles size={16} /> Grounded AI
            </span>
            <span className="flex items-center gap-2">
              <FileDown size={16} /> PDF export
            </span>
          </div>
          <Link
            href="/sign-in"
            className="rounded-full bg-zinc-900 px-8 py-3 text-white font-medium hover:bg-zinc-700 transition-colors"
          >
            Get started
          </Link>
        </main>
      </Unauthenticated>
    </div>
  );
}
