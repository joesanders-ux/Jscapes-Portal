import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { FormDialog } from "@/components/FormDialog";
import { monthlyVanStatus, vanDateAttention } from "@/lib/vans";
import { CheckForm } from "./CheckForm";
import { VanForm } from "./VanForms";
import { CHECK_SELECT, CheckCard, vanLabel, type CheckRow } from "./CheckCard";

type Search = { tab?: string; van?: string; check?: string; month?: string; issues?: string; done?: string };

const DONE: Record<string, string> = {
  checked: "Van check submitted. Thank you.",
};

const uuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);
// Every control in the filter bar is the same height (2.75rem), so the boxes and the buttons line up.
const field = "h-11 rounded border border-line bg-white px-3 font-normal";
const primary = "btn-primary h-11";
const small = "btn-outline h-11";

export default async function VansPage({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const isAdmin = user.role === "admin";
  // Staff only ever see the monthly reminder and the Submit a check button. The tabs are admin-only, and each is
  // guarded here on the server. Vehicles comes first, because that is where the work starts.
  const tab = isAdmin && searchParams.tab === "records" ? "records" : "vehicles";
  const done = searchParams.done ? DONE[searchParams.done] : undefined;
  const { vans, due, monthLabel } = await monthlyVanStatus();
  // ?check=1 opens the form; ?check=<van id> opens it with that van chosen. (?van= is the Records filter.)
  const defaultVan = uuid(searchParams.check) && vans.some((v) => v.id === searchParams.check) ? searchParams.check : undefined;
  const openCheck = Boolean(defaultVan) || searchParams.check === "1";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Van Compliance</h1>
        {vans.length > 0 && (
          <FormDialog label="Submit a check" title="Submit a van check" defaultOpen={openCheck} triggerClassName="btn-primary">
            <CheckForm vans={vans.map((v) => ({ id: v.id, label: vanLabel(v) }))} defaultVan={defaultVan} />
          </FormDialog>
        )}
      </div>

      {isAdmin && (
        <nav aria-label="Van compliance sections" className="seg self-start">
          {[
            { id: "vehicles", label: "Vehicles" },
            { id: "records", label: "Records" },
          ].map((t) => (
            <Link key={t.id} href={`/vans?tab=${t.id}`} aria-current={tab === t.id ? "page" : undefined} className="seg-item">
              {t.label}
            </Link>
          ))}
        </nav>
      )}

      {done && <p role="status" className="rounded border border-brand bg-brand-soft p-3 text-sm">{done}</p>}

      {vans.length === 0 ? (
        <p className="rounded border border-line bg-surface-raised p-4">
          No vans have been added yet.{isAdmin ? " Add them under the Vehicles tab." : " Ask an administrator to add them."}
        </p>
      ) : due.length > 0 ? (
        <section aria-labelledby="due" className="rounded-lg border border-warn bg-white p-4">
          <h2 id="due" className="font-semibold text-warn">Monthly van checks due for {monthLabel}</h2>
          <p className="mt-1 text-sm">These vans have not had a check recorded this month:</p>
          <ul className="mt-2 flex flex-col gap-1">
            {due.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-x-3 text-sm">
                <span className="font-medium">{vanLabel(v)}</span>
                <Link href={`/vans?check=${v.id}`} className="text-brand-text underline">Check this van<span className="sr-only">: {v.registration}</span></Link>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p role="status" className="rounded border border-brand bg-brand-soft p-3 text-sm">
          All {vans.length} {vans.length === 1 ? "van has" : "vans have"} had a check recorded for {monthLabel}.
        </p>
      )}

      {isAdmin && tab === "records" && <RecordsTab search={searchParams} />}
      {isAdmin && tab === "vehicles" && <VehiclesTab />}
    </div>
  );
}

async function RecordsTab({ search }: { search: Search }) {
  const vanFilter = uuid(search.van) ? search.van : null;
  const monthFilter = /^\d{4}-(0[1-9]|1[0-2])$/.test(search.month ?? "") ? `${search.month}-01` : null;
  const issuesOnly = search.issues === "1";

  const [vansRes, checksRes] = await Promise.all([
    db().query<{ id: string; registration: string; description: string }>("SELECT id, registration, description FROM vans ORDER BY registration"),
    db().query<CheckRow>(
      `SELECT * FROM (${CHECK_SELECT}
          WHERE ($1::uuid IS NULL OR c.van_id = $1)
            AND ($2::date IS NULL OR ((c.checked_at AT TIME ZONE 'Europe/London') >= $2::date
                                  AND (c.checked_at AT TIME ZONE 'Europe/London') <  $2::date + interval '1 month'))
       ) t
       WHERE (NOT $3::boolean OR t.flagged)
       ORDER BY t.checked_at DESC
       LIMIT 100`,
      [vanFilter, monthFilter, issuesOnly]
    ),
  ]);
  const checks = checksRes.rows;

  return (
    <>
      <form method="get" className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface-raised p-4">
        <input type="hidden" name="tab" value="records" />
        <label className="flex flex-col gap-1 text-sm font-medium">Van
          <select name="van" defaultValue={vanFilter ?? ""} className={field}>
            <option value="">All vans</option>
            {vansRes.rows.map((v) => <option key={v.id} value={v.id}>{vanLabel(v)}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Month
          <input type="month" name="month" defaultValue={search.month ?? ""} className={field} />
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="issues" value="1" defaultChecked={issuesOnly} className="h-5 w-5 accent-brand-text" />
          Needs attention only
        </label>
        <button className={primary}>Filter</button>
        <Link href="/vans?tab=records" className={small}>Clear</Link>
      </form>

      <p className="text-sm text-ink-muted" role="status">
        {checks.length === 0 ? "No checks match." : `Showing ${checks.length} check${checks.length === 1 ? "" : "s"}, newest first${checks.length === 100 ? " (the latest 100; narrow the filter to see others)" : ""}.`}
      </p>

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {checks.map((c) => <CheckCard key={c.id} c={c} />)}
      </ul>
    </>
  );
}

async function VehiclesTab() {
  const [{ rows }, attention] = await Promise.all([
    db().query<{ id: string; registration: string; description: string; active: boolean }>(
      "SELECT id, registration, description, active FROM vans ORDER BY active DESC, registration"
    ),
    vanDateAttention(),
  ]);

  return (
    <section aria-labelledby="vehicles" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="vehicles" className="text-xl font-semibold">Vehicles</h2>
        <FormDialog label="Add vehicle" title="Add a vehicle" triggerClassName="btn-outline">
          <VanForm />
        </FormDialog>
      </div>

      {rows.length === 0 ? (
        <p className="text-ink-muted">No vehicles yet. Use Add vehicle to add the first one.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((v) => {
            const a = attention.get(v.id);
            return (
              <li key={v.id}>
                <Link
                  href={`/vans/${v.id}`}
                  className={`flex h-full flex-col gap-2 rounded-xl border border-line bg-surface-raised p-4 shadow-sm transition-shadow hover:shadow-md ${v.active ? "" : "opacity-75"}`}
                >
                  <span className="text-lg font-semibold">{v.description || "Make and model not added"}</span>
                  <span className="self-start rounded-md border border-line bg-white px-2.5 py-1 text-sm font-semibold tracking-wide">{v.registration}</span>
                  {!v.active && <span className="self-start rounded border border-line px-2 py-0.5 text-xs font-semibold text-ink-muted">Deactivated</span>}
                  {a && a.overdue > 0 && <span className="text-sm font-medium text-danger"><span aria-hidden="true">▲ </span>{a.overdue} {a.overdue === 1 ? "date" : "dates"} overdue</span>}
                  {a && a.overdue === 0 && a.soon > 0 && <span className="text-sm font-medium text-warn"><span aria-hidden="true">◆ </span>{a.soon} {a.soon === 1 ? "date" : "dates"} due soon</span>}
                  <span className="mt-auto pt-1 text-sm text-brand-text underline">View vehicle<span className="sr-only">: {v.registration}</span></span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
