import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { todayLondon } from "@/lib/dates";
import { QUARTERS, groupItems, itemQuarters, offListQuarters } from "@/lib/stock-report";

export const dynamic = "force-dynamic";

// The Stock report as spreadsheets, for administrators only (anyone else gets a 404).
const cell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  // Stops a spreadsheet treating text that starts with = + - @ as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
const send = (name: string, lines: string[][]) =>
  new Response("\uFEFF" + lines.map((l) => l.map(cell).join(",")).join("\r\n") + "\r\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" },
  });

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") return new Response("Not found", { status: 404 });
  const q = new URL(req.url).searchParams;
  const thisYear = Number(todayLondon().slice(0, 4));
  const y = Number(q.get("year"));
  const year = Number.isInteger(y) && y >= 2000 && y <= thisYear ? y : thisYear;
  const category = q.get("category") ?? "";

  if (q.get("kind") === "orders") {
    const { rows } = await db().query(
      `SELECT to_char(o.requested_at AT TIME ZONE 'Europe/London', 'DD/MM/YYYY') AS requested_on, r.name AS requested_by,
              coalesce(i.category, '') AS category, o.item_name, o.quantity::text AS quantity, o.status,
              to_char(o.status_at AT TIME ZONE 'Europe/London', 'DD/MM/YYYY') AS status_on, s.name AS status_by, o.note
         FROM stock_orders o
         LEFT JOIN stock_items i ON i.id = o.item_id
         LEFT JOIN users r ON r.id = o.requested_by
         LEFT JOIN users s ON s.id = o.status_by
        WHERE extract(year FROM o.requested_at AT TIME ZONE 'Europe/London')::int = $1::int
          AND ($2::text = '' OR i.category = $2::text)
        ORDER BY o.requested_at`,
      [year, category]
    );
    const lines = [["Requested on", "Requested by", "Category", "Item", "Quantity", "Status", "Status date", "Status changed by", "Note"]];
    for (const r of rows) lines.push([r.requested_on, r.requested_by, r.category || "Not on the list", r.item_name, r.quantity, r.status, r.status_on, r.status_by, r.note]);
    return send(`stock-order-requests-${year}.csv`, lines);
  }

  const items = groupItems(await itemQuarters(year)).filter((i) => !category || i.category === category);
  const lines = [["Year", "Quarter", "Category", "Item", "Counted in", "Orders raised", "Quantity asked for", "Quantity received", "Count before the quarter", "Latest count in the quarter", "Used", "Change in use on the previous quarter"]];
  for (const i of items) {
    for (const qt of QUARTERS) {
      const c = i.q[qt.n];
      const prev = qt.n > 1 ? i.q[qt.n - 1] : undefined;
      const change = c.used !== null && prev && prev.used !== null ? String(c.used - prev.used) : "";
      lines.push([String(year), qt.label, i.category, i.name, i.unit, String(c.orders), String(c.requested), String(c.received),
        c.used !== null && c.opening !== null ? String(c.opening) : "", c.used !== null && c.closing !== null ? String(c.closing) : "", c.used !== null ? String(c.used) : "", change]);
    }
  }
  if (!category) {
    for (const o of await offListQuarters(year)) {
      lines.push([String(year), QUARTERS[o.quarter - 1].label, "Not on the list", o.name, "", String(o.orders), String(o.requested), "", "", "", "", ""]);
    }
  }
  return send(`stock-report-${year}${category ? `-${category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : ""}.csv`, lines);
}
