import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { FormDialog } from "@/components/FormDialog";
import { ORDER_STATUS, fmtQty, type OrderStatus } from "@/lib/stock-shared";
import { cancelOwnOrder, setOrderStatus } from "./actions";
import { ItemForm, OrderForm, QuantityForm } from "./StockForms";

type Search = { tab?: string; q?: string; done?: string };

const DONE: Record<string, string> = {
  added: "Item added.",
  saved: "Item saved.",
  quantity: "Stock quantity updated.",
  removed: "Item removed from the list.",
  requested: "Order request sent. The administrators have been told.",
  order: "Request updated.",
  stale: "That request had already been changed, so nothing was done.",
};

type Item = { id: string; name: string; category: string; unit: string; quantity: string; notes: string; updated_at: Date; updated_by: string | null };
type Order = {
  id: string; item_name: string; quantity: string; note: string; status: OrderStatus; requested_at: Date; status_at: Date;
  requested_by: string | null; requested_by_id: string | null; status_by: string | null; item_id: string | null;
};

const fmtDate = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/London" }).format(d);

export default async function StockPage({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const isAdmin = user.role === "admin";
  const tab = searchParams.tab === "orders" ? "orders" : "stock";
  const done = searchParams.done ? DONE[searchParams.done] : undefined;
  const q = (searchParams.q ?? "").trim().slice(0, 100);

  const itemsRes = await db().query<Item>(
    `SELECT i.id, i.name, i.category, i.unit, i.quantity::text AS quantity, i.notes, i.updated_at, u.name AS updated_by
       FROM stock_items i LEFT JOIN users u ON u.id = i.updated_by
      WHERE ($1 = '' OR i.name ILIKE '%' || $1 || '%' OR i.category ILIKE '%' || $1 || '%')
      ORDER BY lower(i.category), lower(i.name)`,
    [tab === "stock" ? q : ""]
  );
  // Every item, for the order form's drop-down and the category suggestions (the list above may be filtered by a search).
  const allItems = (await db().query<{ id: string; name: string; category: string }>("SELECT id, name, category FROM stock_items ORDER BY lower(name)")).rows;
  const orders = tab === "orders"
    ? (await db().query<Order>(
        `SELECT o.id, o.item_id, o.item_name, o.quantity::text AS quantity, o.note, o.status, o.requested_at, o.status_at,
                r.name AS requested_by, o.requested_by AS requested_by_id, s.name AS status_by
           FROM stock_orders o LEFT JOIN users r ON r.id = o.requested_by LEFT JOIN users s ON s.id = o.status_by
          ORDER BY (o.status IN ('requested', 'ordered')) DESC, CASE WHEN o.status IN ('requested', 'ordered') THEN o.requested_at END ASC, o.status_at DESC
          LIMIT 100`
      )).rows
    : [];
  const openOrders = (await db().query<{ n: number }>("SELECT count(*)::int AS n FROM stock_orders WHERE status IN ('requested', 'ordered')")).rows[0].n;
  const categories = Array.from(new Set(allItems.map((i) => i.category).filter(Boolean))).sort((a, b) => a.localeCompare(b, "en-GB"));
  const orderItems = allItems.map((i) => ({ id: i.id, label: i.name }));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Stock</h1>
        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <FormDialog label="Add item" title="Add a stock item" triggerClassName="btn-outline">
              <ItemForm categories={categories} />
            </FormDialog>
          )}
          <FormDialog label="Request an order" title="Request an order" triggerClassName="btn-primary">
            <OrderForm items={orderItems} />
          </FormDialog>
        </div>
      </div>

      <nav aria-label="Stock sections" className="seg self-start">
        <Link href="/stock" aria-current={tab === "stock" ? "page" : undefined} className="seg-item">Stock list</Link>
        <Link href="/stock?tab=orders" aria-current={tab === "orders" ? "page" : undefined} className="seg-item">
          Orders{openOrders > 0 ? ` (${openOrders} open)` : ""}
        </Link>
      </nav>

      {done && <p role="status" className="rounded border border-brand bg-brand-soft p-3 text-sm">{done}</p>}

      {tab === "stock" ? (
        <>
          <form method="get" role="search" className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm font-medium">Search the list
              <input type="search" name="q" defaultValue={q} placeholder="Name or category" className="h-11 w-64 max-w-full rounded border border-line bg-white px-3 font-normal" />
            </label>
            <button className="btn-outline h-11">Search</button>
            {q && <Link href="/stock" className="btn-outline h-11">Clear</Link>}
          </form>

          {itemsRes.rows.length === 0 ? (
            <p className="rounded-lg border border-line bg-surface-raised p-4 text-ink-muted">
              {q ? "No items match that search." : isAdmin ? "No stock items yet. Use Add item to start the list." : "No stock items have been added yet."}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-line bg-surface-raised">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <caption className="sr-only">Stock list</caption>
                <thead className="border-b border-line bg-white text-ink-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">Item</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Category</th>
                    <th scope="col" className="px-4 py-3 font-semibold">In stock</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Last updated</th>
                    <th scope="col" className="px-4 py-3 font-semibold"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {itemsRes.rows.map((i) => {
                    const qty = Number(i.quantity);
                    return (
                      <tr key={i.id} className="border-b border-line last:border-0 align-top">
                        <th scope="row" className="px-4 py-3 font-medium">
                          {i.name}
                          {i.notes && <span className="block text-xs font-normal text-ink-muted">{i.notes}</span>}
                        </th>
                        <td className="px-4 py-3">{i.category || "–"}</td>
                        <td className="px-4 py-3">
                          <span className="font-semibold">{fmtQty(qty)}{i.unit ? ` ${i.unit}` : ""}</span>
                          {qty === 0 && <span className="ml-2 rounded border border-danger px-1.5 py-0.5 text-xs font-semibold text-danger"><span aria-hidden="true">▲ </span>Out of stock</span>}
                        </td>
                        <td className="px-4 py-3 text-ink-muted">{fmtDate(i.updated_at)}{i.updated_by ? ` by ${i.updated_by}` : ""}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap justify-end gap-2">
                            <FormDialog label={<>Request<span className="sr-only"> {i.name}</span></>} title={`Request an order: ${i.name}`} triggerClassName="btn-sm">
                              <OrderForm items={orderItems} defaultItem={i.id} />
                            </FormDialog>
                            {isAdmin && (
                              <>
                                <FormDialog label={<>Update quantity<span className="sr-only"> for {i.name}</span></>} title="Update quantity" triggerClassName="btn-sm">
                                  <QuantityForm id={i.id} name={i.name} quantity={i.quantity} unit={i.unit} />
                                </FormDialog>
                                <FormDialog label={<>Edit<span className="sr-only"> {i.name}</span></>} title="Edit stock item" triggerClassName="btn-sm">
                                  <ItemForm categories={categories} item={i} />
                                </FormDialog>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : orders.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface-raised p-4 text-ink-muted">No orders have been requested yet. Use Request an order to ask for something.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {orders.map((o) => {
            const st = ORDER_STATUS[o.status];
            const mineOpen = o.status === "requested" && o.requested_by_id === user.id;
            return (
              <li key={o.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-line bg-surface-raised p-4 shadow-sm">
                <div className="flex flex-col gap-1">
                  <p className="font-semibold">{fmtQty(Number(o.quantity))} x {o.item_name}</p>
                  <p className="text-sm text-ink-muted">
                    Requested {fmtDate(o.requested_at)}{o.requested_by ? ` by ${o.requested_by}` : ""}
                    {o.status !== "requested" && o.status_by ? `. ${st.label} ${fmtDate(o.status_at)} by ${o.status_by}` : ""}
                  </p>
                  {o.note && <p className="text-sm">{o.note}</p>}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${st.classes}`}>
                    <span aria-hidden="true">{st.symbol}</span>{st.label}
                  </span>
                  <div className="flex flex-wrap justify-end gap-2">
                    {isAdmin && o.status === "requested" && <form action={setOrderStatus.bind(null, o.id, "ordered")}><button className="btn-sm">Mark ordered</button></form>}
                    {isAdmin && (o.status === "requested" || o.status === "ordered") && (
                      <form action={setOrderStatus.bind(null, o.id, "received")}>
                        <button className="btn-sm">{o.item_id ? "Mark received and add to stock" : "Mark received"}</button>
                      </form>
                    )}
                    {isAdmin && (o.status === "requested" || o.status === "ordered") && <form action={setOrderStatus.bind(null, o.id, "cancelled")}><button className="btn-sm">Cancel</button></form>}
                    {!isAdmin && mineOpen && <form action={cancelOwnOrder.bind(null, o.id)}><button className="btn-sm">Cancel my request</button></form>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
