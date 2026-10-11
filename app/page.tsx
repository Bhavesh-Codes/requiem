"use client";

import { useConvexAuth } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import Landing from "@/components/landing/Landing";

export default function Home() {
  const { isAuthenticated } = useConvexAuth();
  const router = useRouter();

  // Signed-in users skip the landing page.
  useEffect(() => {
    if (isAuthenticated) router.replace("/dashboard");
  }, [isAuthenticated, router]);

  if (isAuthenticated) return null;
  return <Landing />;
}
