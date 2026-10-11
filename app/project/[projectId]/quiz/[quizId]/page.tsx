import { Suspense } from "react";
import { ComingSoon } from "@/components/ComingSoon";
import { PageLoading } from "@/components/PageLoading";

export default function QuizPage({
  params,
}: {
  params: Promise<{ projectId: string; quizId: string }>;
}) {
  return (
    <Suspense fallback={<PageLoading />}>
      <ComingSoon params={params} title="Quiz" phase="Phase 3" />
    </Suspense>
  );
}
