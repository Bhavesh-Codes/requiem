import { Suspense } from "react";
import { GroupQuizClient } from "@/components/quiz/QuizPlayer";
import { PageLoading } from "@/components/PageLoading";

export default function GroupQuizPage({
  params,
}: {
  params: Promise<{ groupId: string; quizId: string }>;
}) {
  return (
    <Suspense fallback={<PageLoading label="Loading quiz…" />}>
      <GroupQuizClient params={params} />
    </Suspense>
  );
}
