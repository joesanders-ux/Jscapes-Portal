import { requireUser } from "@/lib/auth";

export default async function StockPage() {
  await requireUser();
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Stock</h1>
      <p className="rounded-lg border border-line bg-surface-raised p-4 text-ink-muted">
        Nothing has been added to Stock yet.
      </p>
    </div>
  );
}
