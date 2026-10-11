import { Suspense } from "react";
import { ComingSoon } from "@/components/ComingSoon";
import { PageLoading } from "@/components/PageLoading";

export default function ProgressPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  return (
    <Suspense fallback={<PageLoading />}>
      <ComingSoon params={params} title="My progress" phase="Phase 4" />
    </Suspense>
  );
}
