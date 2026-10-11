import { Suspense } from "react";
import { QuizClient } from "@/components/quiz/QuizPlayer";
import { PageLoading } from "@/components/PageLoading";

export default function QuizPage({
  params,
}: {
  params: Promise<{ projectId: string; quizId: string }>;
}) {
  return (
    <Suspense fallback={<PageLoading label="Loading quiz…" />}>
      <QuizClient params={params} />
    </Suspense>
  );
}
