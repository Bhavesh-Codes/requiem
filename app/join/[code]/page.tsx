import { Suspense } from "react";
import { JoinClient } from "./JoinClient";
import { PageLoading } from "@/components/PageLoading";

export default function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  return (
    <Suspense fallback={<PageLoading />}>
      <JoinClient params={params} />
    </Suspense>
  );
}
