"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AuthGate } from "./AuthGate";

export function ComingSoon({
  params,
  title,
  phase,
}: {
  params: Promise<{ projectId: string }>;
  title: string;
  phase: string;
}) {
  const { projectId } = use(params);
  return (
    <AuthGate>
      <div className="min-h-screen bg-zinc-50 flex flex-col items-center justify-center gap-3 text-center px-4">
        <h1 className="text-2xl font-semibold text-zinc-900">{title}</h1>
        <p className="text-zinc-500 text-sm">Coming in {phase}.</p>
        <Link
          href={`/project/${projectId}`}
          className="mt-2 flex items-center gap-1.5 text-sm text-zinc-600 hover:text-zinc-900"
        >
          <ArrowLeft size={14} /> Back to notes
        </Link>
      </div>
    </AuthGate>
  );
}
