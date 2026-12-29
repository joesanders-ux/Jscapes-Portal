import { db } from "@/lib/db";
import { CATEGORY_LABELS } from "@/lib/stock-shared";

// Numbers for the Stock report. Quarters are calendar quarters in UK time: Q1 Jan-Mar, Q2 Apr-Jun, Q3 Jul-Sep, Q4 Oct-Dec.
export const QUARTERS = [
  { n: 1, label: "Q1", months: "Jan to Mar" },
  { n: 2, label: "Q2", months: "Apr to Jun" },
  { n: 3, label: "Q3", months: "Jul to Sep" },
  { n: 4, label: "Q4", months: "Oct to Dec" },
] as const;

export type LevelKind = "now" | "counted" | "carried" | "none";
export type ItemQuarter = {
  itemId: string; name: string; category: string; unit: string; quarter: number;
  orders: number; requested: number; received: number;
  opening: number | null; used: number | null;
  /** Stock level for the quarter: the stock now (quarter in progress), the latest count by its end, or none. */
  level: number | null; levelOn: string | null; levelKind: LevelKind; future: boolean;
};
export type OffListQuarter = { name: string; quarter: number; orders: number; requested: number };

const num = (v: string | null) => (v === null ? null : Number(v));

/**
 * One row per current item per quarter of the year.
 * Orders raised and quantity requested count the requests made in the quarter (cancelled ones count as raised but not as
 * requested); received is what arrived in the quarter. Used is only worked out when there is a stock count before the
 * quarter began and a later one by the end of it: used = opening count + received between the two counts - closing count.
 * The stock level is separate: for the quarter in progress it is the stock now, for a finished one the latest count by its
 * end (carried forward from an earlier quarter if there was no stock take in it).
 */
export async function itemQuarters(year: number): Promise<ItemQuarter[]> {
  const { rows } = await db().query<{
    id: string; name: string; category: string; unit: string; n: number; orders: number; requested: string; received: string;
    opening: string | null; used: string | null; level: string | null; level_on: string | null; level_kind: LevelKind; future: boolean;
  }>(
    `WITH q AS (
       SELECT n, (make_date($1::int, (n - 1) * 3 + 1, 1)::timestamp AT TIME ZONE 'Europe/London') AS s,
                 ((make_date($1::int, (n - 1) * 3 + 1, 1) + interval '3 months')::timestamp AT TIME ZONE 'Europe/London') AS e
         FROM generate_series(1, 4) AS n
     )
     SELECT i.id, i.name, i.category, i.unit, q.n,
            (SELECT count(*) FROM stock_orders o WHERE o.item_id = i.id AND o.requested_at >= q.s AND o.requested_at < q.e)::int AS orders,
            (SELECT coalesce(sum(o.quantity), 0) FROM stock_orders o WHERE o.item_id = i.id AND o.status <> 'cancelled' AND o.requested_at >= q.s AND o.requested_at < q.e)::text AS requested,
            (SELECT coalesce(sum(o.quantity), 0) FROM stock_orders o WHERE o.item_id = i.id AND o.status = 'received' AND o.status_at >= q.s AND o.status_at < q.e)::text AS received,
            op.quantity::text AS opening,
            CASE WHEN op.counted_at IS NOT NULL AND cl.counted_at > op.counted_at
                 THEN (op.quantity + rb.qty - cl.quantity)::text END AS used,
            -- Stock level: a quarter still in progress shows the stock now; a finished one shows the latest count by its end.
            CASE WHEN q.s > now() THEN NULL WHEN q.e > now() THEN i.quantity::text ELSE cl.quantity::text END AS level,
            CASE WHEN q.s > now() THEN NULL
                 WHEN q.e > now() THEN to_char(now() AT TIME ZONE 'Europe/London', 'DD/MM/YYYY')
                 ELSE to_char(cl.counted_at AT TIME ZONE 'Europe/London', 'DD/MM/YYYY') END AS level_on,
            CASE WHEN q.s > now() THEN 'none' WHEN q.e > now() THEN 'now' WHEN cl.counted_at IS NULL THEN 'none'
                 WHEN cl.counted_at < q.s THEN 'carried' ELSE 'counted' END AS level_kind,
            (q.s > now()) AS future
       FROM stock_items i
      CROSS JOIN q
       LEFT JOIN LATERAL (SELECT c.quantity, c.counted_at FROM stock_counts c WHERE c.item_id = i.id AND c.counted_at < q.s ORDER BY c.counted_at DESC LIMIT 1) op ON true
       LEFT JOIN LATERAL (SELECT c.quantity, c.counted_at FROM stock_counts c WHERE c.item_id = i.id AND c.counted_at < q.e ORDER BY c.counted_at DESC LIMIT 1) cl ON true
       LEFT JOIN LATERAL (SELECT coalesce(sum(o.quantity), 0) AS qty FROM stock_orders o
                           WHERE o.item_id = i.id AND o.status = 'received' AND o.status_at > op.counted_at AND o.status_at <= cl.counted_at) rb ON true
      ORDER BY lower(i.category), lower(i.name), q.n`,
    [year]
  );
  return rows.map((r) => ({
    itemId: r.id, name: r.name, category: r.category, unit: r.unit, quarter: r.n, orders: r.orders,
    requested: Number(r.requested), received: Number(r.received), opening: num(r.opening), used: num(r.used),
    level: num(r.level), levelOn: r.level_on, levelKind: r.level_kind, future: r.future,
  }));
}

/** Requests for something not on the list (or an item that was later removed), by name and quarter. */
export async function offListQuarters(year: number): Promise<OffListQuarter[]> {
  const { rows } = await db().query<{ name: string; n: number; orders: number; requested: string }>(
    `SELECT min(o.item_name) AS name,
            ((extract(month FROM o.requested_at AT TIME ZONE 'Europe/London')::int - 1) / 3 + 1) AS n,
            count(*)::int AS orders,
            coalesce(sum(o.quantity) FILTER (WHERE o.status <> 'cancelled'), 0)::text AS requested
       FROM stock_orders o
      WHERE o.item_id IS NULL AND extract(year FROM o.requested_at AT TIME ZONE 'Europe/London')::int = $1::int
      GROUP BY lower(btrim(o.item_name)), 2
      ORDER BY lower(btrim(min(o.item_name))), 2`,
    [year]
  );
  return rows.map((r) => ({ name: r.name, quarter: r.n, orders: r.orders, requested: Number(r.requested) }));
}

/** Years to offer in the report: from the earliest record to this year. */
export async function reportYears(thisYear: number): Promise<number[]> {
  const { rows } = await db().query<{ y: number | null }>(
    `SELECT least(
        (SELECT min(extract(year FROM requested_at AT TIME ZONE 'Europe/London'))::int FROM stock_orders),
        (SELECT min(extract(year FROM counted_at AT TIME ZONE 'Europe/London'))::int FROM stock_counts)
      ) AS y`
  );
  const first = Math.min(rows[0]?.y ?? thisYear, thisYear);
  const out: number[] = [];
  for (let y = thisYear; y >= first; y--) out.push(y);
  return out;
}

/** Category labels in the usual order, then any older category, for grouping a report. */
export function categoryOrder(present: string[]): string[] {
  const known = CATEGORY_LABELS.filter((c) => present.includes(c));
  const rest = Array.from(new Set(present.filter((c) => !CATEGORY_LABELS.includes(c)))).sort((a, b) => a.localeCompare(b, "en-GB"));
  return [...known, ...rest];
}

export type ItemSummary = { itemId: string; name: string; category: string; unit: string; q: Record<number, ItemQuarter> };
export function groupItems(rows: ItemQuarter[]): ItemSummary[] {
  const map = new Map<string, ItemSummary>();
  for (const r of rows) {
    let s = map.get(r.itemId);
    if (!s) { s = { itemId: r.itemId, name: r.name, category: r.category, unit: r.unit, q: {} }; map.set(r.itemId, s); }
    s.q[r.quarter] = r;
  }
  return Array.from(map.values());
}

/** One request, for the order list in the PDF. */
export type OrderRequestRow = { requestedOn: string; requestedBy: string; category: string; item: string; quantity: number; status: string; note: string };

export async function orderRequests(year: number, category: string): Promise<OrderRequestRow[]> {
  const { rows } = await db().query<{ requested_on: string; requested_by: string | null; category: string | null; item_name: string; quantity: string; status: string; note: string }>(
    `SELECT to_char(o.requested_at AT TIME ZONE 'Europe/London', 'DD/MM/YYYY') AS requested_on, r.name AS requested_by,
            i.category, o.item_name, o.quantity::text AS quantity, o.status, o.note
       FROM stock_orders o
       LEFT JOIN stock_items i ON i.id = o.item_id
       LEFT JOIN users r ON r.id = o.requested_by
      WHERE extract(year FROM o.requested_at AT TIME ZONE 'Europe/London')::int = $1::int
        AND ($2::text = '' OR i.category = $2::text)
      ORDER BY o.requested_at`,
    [year, category]
  );
  return rows.map((r) => ({
    requestedOn: r.requested_on, requestedBy: r.requested_by ?? "", category: r.category ?? "Not on the list", item: r.item_name,
    quantity: Number(r.quantity), status: r.status, note: r.note,
  }));
}

const fmt = (n: number) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(n);

/**
 * The lines shown for one item in one quarter, in the page and in the PDF, so both always say the same thing:
 * stock level (with how it changed on the previous quarter), where that level comes from, orders, received, and used.
 */
export function quarterLines(item: ItemSummary, n: number): { tone: "strong" | "normal" | "muted"; text: string }[] {
  const c = item.q[n];
  const prev = n > 1 ? item.q[n - 1] : undefined;
  const u = item.unit ? ` ${item.unit}` : "";
  if (c.future) return [{ tone: "muted", text: "Not started yet" }];
  const change = (cur: number | null, before: number | null | undefined) =>
    cur !== null && before !== null && before !== undefined && cur !== before ? ` (${cur > before ? "up" : "down"} ${fmt(Math.abs(cur - before))})` : "";
  const lines: { tone: "strong" | "normal" | "muted"; text: string }[] = [];
  if (c.level !== null) {
    lines.push({ tone: "strong", text: `Stock: ${fmt(c.level)}${u}${change(c.level, prev?.level)}` });
    lines.push({ tone: "muted", text: c.levelKind === "now" ? `as at today, ${c.levelOn}` : c.levelKind === "carried" ? `last counted ${c.levelOn}` : `counted ${c.levelOn}` });
  } else {
    lines.push({ tone: "muted", text: "Stock: no count yet" });
  }
  lines.push({ tone: "normal", text: c.orders === 0 ? "No orders" : `Orders: ${c.orders} (${fmt(c.requested)}${u} asked for)` });
  if (c.received > 0) lines.push({ tone: "normal", text: `Received: ${fmt(c.received)}${u}` });
  lines.push({ tone: c.used !== null ? "normal" : "muted", text: c.used !== null ? `Used: ${fmt(c.used)}${u}${change(c.used, prev?.used)}` : "Used: not known" });
  return lines;
}
