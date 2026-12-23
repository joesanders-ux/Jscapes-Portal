// Shared by the server and the browser.
export const ORDER_STATUS = {
  requested: { label: "Requested", symbol: "●", classes: "border-warn text-warn" },
  ordered: { label: "Ordered", symbol: "◆", classes: "border-brand-text text-brand-text" },
  received: { label: "Received", symbol: "✓", classes: "border-brand-text text-brand-text" },
  cancelled: { label: "Cancelled", symbol: "✗", classes: "border-line text-ink-muted" },
} as const;
export type OrderStatus = keyof typeof ORDER_STATUS;

/** 12 or 12.5, never 12.00. */
export const fmtQty = (n: number) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(n);

/** Parses a typed quantity ("12", "2.5"); null if it is not a sensible number. */
export function parseQty(raw: FormDataEntryValue | null, opts: { min: number }): number | null {
  const s = String(raw ?? "").trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n >= opts.min && n <= 1_000_000 ? n : null;
}

/** The stock categories, each with its own tab. Items must be in one of these when added or changed. */
export const STOCK_CATEGORIES = [
  { key: "disposables", label: "Disposables" },
  { key: "raw-materials", label: "Raw Materials" },
  { key: "ppe", label: "PPE" },
  { key: "equipment-consumables", label: "Equipment consumables" },
] as const;
export const CATEGORY_LABELS: string[] = STOCK_CATEGORIES.map((c) => c.label);
export const isCategory = (v: string) => CATEGORY_LABELS.includes(v);
