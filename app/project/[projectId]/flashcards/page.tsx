import { Suspense } from "react";
import { ComingSoon } from "@/components/ComingSoon";
import { PageLoading } from "@/components/PageLoading";

export default function FlashcardsPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  return (
    <Suspense fallback={<PageLoading />}>
      <ComingSoon params={params} title="Flashcards" phase="Phase 4" />
    </Suspense>
  );
}
