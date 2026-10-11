import { Loading } from "@/components/ui/kit";

export function PageLoading({ label = "Loading…" }: { label?: string }) {
  return <Loading label={label} />;
}
