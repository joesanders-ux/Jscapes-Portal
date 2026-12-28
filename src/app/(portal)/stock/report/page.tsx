import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { todayLondon } from "@/lib/dates";
import { QUARTERS, categoryOrder, groupItems, itemQuarters, offListQuarters, reportYears, type ItemSummary } from "@/lib/stock-report";
import { fmtQty } from "@/lib/stock-shared";

type Search = { year?: string; category?: string };

const field = "h-11 rounded border border-line bg-white px-3 font-normal";

function Used({ item, n }: { item: ItemSummary; n: number }) {
  const c = item.q[n];
  const prev = n > 1 ? item.q[n - 1] : undefined;
  const unit = item.unit ? ` ${item.unit}` : "";
  const delta = c.used !== null && prev && prev.used !== null ? c.used - prev.used : null;
  return (
    <div className="flex flex-col gap-0.5">
      <span className="font-semibold">{c.used !== null ? `Used: ${fmtQty(c.used)}${unit}` : <span className="font-normal text-ink-muted">Used: not known</span>}</span>
      <span>{c.orders === 0 ? "No orders" : `${c.orders} ${c.orders === 1 ? "order" : "orders"}, ${fmtQty(c.requested)}${unit} asked for`}</span>
      {c.received > 0 && <span>{fmtQty(c.received)}{unit} received</span>}
      {delta !== null && delta !== 0 && (
        <span className="text-xs text-ink-muted"><span aria-hidden="true">{delta > 0 ? "▲" : "▼"} </span>{delta > 0 ? "Up" : "Down"} {fmtQty(Math.abs(delta))} on {QUARTERS[n - 2].label}</span>
      )}
      {delta === 0 && <span className="text-xs text-ink-muted">Same as {QUARTERS[n - 2].label}</span>}
    </div>
  );
}

export default async function StockReportPage({ searchParams }: { searchParams: Search }) {
  await requireAdmin();
  const thisYear = Number(todayLondon().slice(0, 4));
  const years = await reportYears(thisYear);
  const year = years.includes(Number(searchParams.year)) ? Number(searchParams.year) : thisYear;
  const [rows, offList] = await Promise.all([itemQuarters(year), offListQuarters(year)]);
  const items = groupItems(rows);
  const present = categoryOrder(items.map((i) => i.category || "No category"));
  const cat = present.includes(searchParams.category ?? "") ? searchParams.category! : "";
  const shownCats = cat ? [cat] : present;
  const query = new URLSearchParams({ year: String(year), ...(cat ? { category: cat } : {}) }).toString();
  const counts = items.filter((i) => [1, 2, 3, 4].some((n) => i.q[n].used !== null)).length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Stock report</h1>
        <Link href="/stock" className="btn-outline">Back to Stock</Link>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">Year
          <select name="year" defaultValue={year} className={field}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Category
          <select name="category" defaultValue={cat} className={`${field} min-w-52`}>
            <option value="">All categories</option>
            {present.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <button className="btn-primary h-11">Show report</button>
      </form>

      <div className="flex flex-wrap gap-2">
        <a href={`/stock/report/csv?kind=summary&${query}`} className="btn-primary">Download the report (CSV)</a>
        <a href={`/stock/report/csv?kind=orders&${query}`} className="btn-outline">Download every order request (CSV)</a>
      </div>

      <section aria-labelledby="how-h" className="rounded-xl border border-line bg-surface-raised p-4 text-sm">
        <h2 id="how-h" className="mb-1 font-semibold">How to read this</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Quarters are calendar quarters: Q1 January to March, Q2 April to June, Q3 July to September, Q4 October to December.</li>
          <li><span className="font-semibold">Orders</span> are the requests made in the quarter. <span className="font-semibold">Received</span> is what arrived in the quarter.</li>
          <li><span className="font-semibold">Used</span> comes from the stock takes: the count before the quarter, plus what was received in between, minus the latest count in the quarter. Every time an administrator uses <span className="font-semibold">Update quantity</span> (or adds an item) it is recorded as a stock take with its date.</li>
          <li>Counts from before this report existed are not known. Each item's current quantity was taken as its first count, so usage appears from the next stock take onwards. If no stock take was done in a quarter, its Used shows "not known".</li>
        </ul>
      </section>

      {items.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface-raised p-4 text-ink-muted">There are no stock items yet.</p>
      ) : (
        <>
          <p className="text-sm text-ink-muted">{counts === 0 ? "No usage can be worked out yet: it needs a stock take in a quarter, after an earlier count." : `${counts} ${counts === 1 ? "item has" : "items have"} usage worked out for ${year}.`}</p>
          {shownCats.map((c) => {
            const list = items.filter((i) => (i.category || "No category") === c);
            const ordersIn = (n: number) => list.reduce((a, i) => a + i.q[n].orders, 0);
            const takesIn = (n: number) => list.filter((i) => i.q[n].used !== null).length;
            return (
              <section key={c} aria-labelledby={`h-${c}`} className="flex flex-col gap-3">
                <h2 id={`h-${c}`} className="text-lg font-semibold">{c}</h2>
                <div className="overflow-x-auto rounded-lg border border-line bg-surface-raised">
                  <table className="w-full min-w-[34rem] text-left text-sm">
                    <caption className="sr-only">{c}: orders raised and stock takes by quarter in {year}</caption>
                    <thead className="border-b border-line bg-white text-ink-muted">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-semibold"><span className="sr-only">Measure</span></th>
                        {QUARTERS.map((q) => <th key={q.n} scope="col" className="px-4 py-3 font-semibold">{q.label} <span className="font-normal">({q.months})</span></th>)}
                        <th scope="col" className="px-4 py-3 font-semibold">{year}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-line">
                        <th scope="row" className="px-4 py-3 font-medium">Orders raised</th>
                        {QUARTERS.map((q) => <td key={q.n} className="px-4 py-3">{ordersIn(q.n)}</td>)}
                        <td className="px-4 py-3 font-semibold">{QUARTERS.reduce((a, q) => a + ordersIn(q.n), 0)}</td>
                      </tr>
                      <tr>
                        <th scope="row" className="px-4 py-3 font-medium">Items with usage worked out</th>
                        {QUARTERS.map((q) => <td key={q.n} className="px-4 py-3">{takesIn(q.n)} of {list.length}</td>)}
                        <td className="px-4 py-3" />
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="overflow-x-auto rounded-lg border border-line bg-surface-raised">
                  <table className="w-full min-w-[54rem] text-left text-sm">
                    <caption className="sr-only">{c}: each item by quarter in {year}</caption>
                    <thead className="border-b border-line bg-white text-ink-muted">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-semibold">Item</th>
                        {QUARTERS.map((q) => <th key={q.n} scope="col" className="px-4 py-3 font-semibold">{q.label}</th>)}
                        <th scope="col" className="px-4 py-3 font-semibold">Used in {year}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((i) => {
                        const known = [1, 2, 3, 4].map((n) => i.q[n].used).filter((u): u is number => u !== null);
                        const total = known.reduce((a, u) => a + u, 0);
                        return (
                          <tr key={i.itemId} className="border-b border-line align-top last:border-0">
                            <th scope="row" className="px-4 py-3 font-medium">{i.name}{i.unit && <span className="block text-xs font-normal text-ink-muted">counted in {i.unit}</span>}</th>
                            {QUARTERS.map((q) => <td key={q.n} className="px-4 py-3"><Used item={i} n={q.n} /></td>)}
                            <td className="px-4 py-3 font-semibold">{known.length ? `${fmtQty(total)}${i.unit ? ` ${i.unit}` : ""}` : <span className="font-normal text-ink-muted">not known</span>}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}

          {!cat && offList.length > 0 && (
            <section aria-labelledby="h-off" className="flex flex-col gap-3">
              <h2 id="h-off" className="text-lg font-semibold">Not on the list (or since removed)</h2>
              <div className="overflow-x-auto rounded-lg border border-line bg-surface-raised">
                <table className="w-full min-w-[34rem] text-left text-sm">
                  <caption className="sr-only">Requests for things not on the stock list, by quarter in {year}</caption>
                  <thead className="border-b border-line bg-white text-ink-muted">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-semibold">What was asked for</th>
                      {QUARTERS.map((q) => <th key={q.n} scope="col" className="px-4 py-3 font-semibold">{q.label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from(new Set(offList.map((o) => o.name.toLowerCase()))).map((key) => {
                      const mine = offList.filter((o) => o.name.toLowerCase() === key);
                      return (
                        <tr key={key} className="border-b border-line last:border-0">
                          <th scope="row" className="px-4 py-3 font-medium">{mine[0].name}</th>
                          {QUARTERS.map((q) => {
                            const m = mine.find((o) => o.quarter === q.n);
                            return <td key={q.n} className="px-4 py-3">{m ? `${m.orders} ${m.orders === 1 ? "order" : "orders"}, ${fmtQty(m.requested)} asked for` : "–"}</td>;
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
