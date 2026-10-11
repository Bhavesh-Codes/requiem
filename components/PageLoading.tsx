export function PageLoading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="min-h-screen flex items-center justify-center text-zinc-400">
      {label}
    </div>
  );
}
