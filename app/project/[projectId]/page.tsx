import { Suspense } from "react";
import { ProjectClient } from "./ProjectClient";
import { PageLoading } from "@/components/PageLoading";

export default function ProjectPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  return (
    <Suspense fallback={<PageLoading label="Loading project…" />}>
      <ProjectClient params={params} />
    </Suspense>
  );
}
