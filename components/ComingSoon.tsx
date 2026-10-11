"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AuthGate } from "./AuthGate";
import { AppLogo, buttonClass } from "@/components/ui/kit";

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
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-brand-paper px-4 text-center">
        <AppLogo />
        <h1 className="mt-4 font-display text-5xl tracking-tight">{title}</h1>
        <p className="text-sm font-semibold text-black/60">Coming in {phase}.</p>
        <Link href={`/project/${projectId}`} className={buttonClass("outline", "md", "mt-2")}>
          <ArrowLeft size={15} /> Back to notes
        </Link>
      </div>
    </AuthGate>
  );
}
