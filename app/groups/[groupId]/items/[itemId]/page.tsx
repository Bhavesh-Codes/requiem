import { Suspense } from "react";
import { ItemViewer } from "./ItemViewer";
import { PageLoading } from "@/components/PageLoading";

export default function GroupItemPage({
  params,
}: {
  params: Promise<{ groupId: string; itemId: string }>;
}) {
  return (
    <Suspense fallback={<PageLoading label="Loading…" />}>
      <ItemViewer params={params} />
    </Suspense>
  );
}
