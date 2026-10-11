import { Suspense } from "react";
import { GroupClient } from "./GroupClient";
import { PageLoading } from "@/components/PageLoading";

export default function GroupPage({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  return (
    <Suspense fallback={<PageLoading label="Loading group…" />}>
      <GroupClient params={params} />
    </Suspense>
  );
}
