import type { ReactNode } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { FormDialog } from "@/components/FormDialog";
import { fmtDmy, todayLondon } from "@/lib/dates";
import { WIND, fmtNum, isUnit, parseNum, type WindKey } from "@/lib/spray-shared";
import { SprayForm } from "./SprayForm";
import { deleteSprayLog } from "./actions";

type Search = { month?: string; operator?: string; done?: string; log?: string; area?: string; amount?: string; unit?: string; water?: string; dose?: string; site?: string };

const DONE: Record<string, string> = {
  added: "Spraying record saved.",
  deleted: "The record was deleted.",
};

type Log = {
  id: string; sprayed_on: string; start_time: string; operator_name: string; certificate_no: string; site: string; target: string; area_m2: string;
  product: string; mapp_number: string; dose_rate: string; amount_used: string; amount_unit: string; water_litres: string | null; equipment: string;
  wind: WindKey; temperature_c: number | null; dry_conditions: boolean; near_water: boolean; ppe_worn: boolean; signs_displayed: boolean; notes: string;
};

const yn = (b: boolean) => (b ? "Yes" : "No");

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
      <dt className="w-56 shrink-0 text-sm font-semibold text-ink-muted">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

export default async function WeedSprayingPage({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const isAdmin = user.role === "admin";
  const today = todayLondon();
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(searchParams.month ?? "") ? `${searchParams.month}-01` : null;
  const operatorFilter = /^[0-9a-f-]{36}$/i.test(searchParams.operator ?? "") ? searchParams.operator! : null;
  const done = searchParams.done ? DONE[searchParams.done] : undefined;
  // "Start a logbook record" in the Area calculator opens the form with its figures filled in. Everything is checked again here.
  const openForm = searchParams.log === "1";
  const num = (v: string | undefined, max: number) => { const n = parseNum(v ?? null, max); return n === null ? undefined : String(n); };
  const prefill = openForm
    ? {
        site: (searchParams.site ?? "").slice(0, 150),
        area: num(searchParams.area, 10_000_000),
        amount: num(searchParams.amount, 1_000_000),
        unit: isUnit(searchParams.unit) ? searchParams.unit : undefined,
        water: num(searchParams.water, 1_000_000),
        dose: (searchParams.dose ?? "").slice(0, 100),
      }
    : undefined;

  const [logs, operators] = await Promise.all([
    db().query<Log>(
      `SELECT id, sprayed_on::text AS sprayed_on, to_char(start_time, 'HH24:MI') AS start_time, operator_name, certificate_no, site, target,
              area_m2::text AS area_m2, product, mapp_number, dose_rate, amount_used::text AS amount_used, amount_unit, water_litres::text AS water_litres,
              equipment, wind, temperature_c, dry_conditions, near_water, ppe_worn, signs_displayed, notes
         FROM spray_logs
        WHERE ($1::date IS NULL OR (sprayed_on >= $1::date AND sprayed_on < $1::date + interval '1 month'))
          AND ($2::uuid IS NULL OR operator_id = $2)
        ORDER BY sprayed_on DESC, start_time DESC, created_at DESC
        LIMIT 200`,
      [month, operatorFilter]
    ),
    db().query<{ id: string; name: string }>("SELECT DISTINCT operator_id AS id, operator_name AS name FROM spray_logs WHERE operator_id IS NOT NULL ORDER BY operator_name"),
  ]);
  const csvQuery = new URLSearchParams({ ...(month ? { month: month.slice(0, 7) } : {}), ...(operatorFilter ? { operator: operatorFilter } : {}) }).toString();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">PA6 Weed Spraying Logbook</h1>
        <div className="flex flex-wrap gap-2">
          {isAdmin && <a href={`/weed-spraying/csv${csvQuery ? `?${csvQuery}` : ""}`} className="btn-outline">Download as spreadsheet (CSV)</a>}
          <FormDialog label="Log a spraying" title="Log a spraying" triggerClassName="btn-primary" defaultOpen={openForm}>
            <SprayForm today={today} operator={user.name} prefill={prefill} />
          </FormDialog>
        </div>
      </div>

      <nav aria-label="Weed spraying sections" className="seg self-start">
        <Link href="/weed-spraying" aria-current="page" className="seg-item">Logbook</Link>
        <Link href="/weed-spraying/calculator" className="seg-item">Area calculator</Link>
      </nav>

      {done && <p role="status" className="rounded border border-brand bg-brand-soft p-3 text-sm">{done}</p>}

      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">Month
          <input type="month" name="month" defaultValue={month?.slice(0, 7) ?? ""} className="h-11 rounded border border-line bg-white px-3 font-normal" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Operator
          <select name="operator" defaultValue={operatorFilter ?? ""} className="h-11 min-w-48 rounded border border-line bg-white px-3 font-normal">
            <option value="">All operators</option>
            {operators.rows.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        <button className="btn-primary h-11">Filter</button>
        {(month || operatorFilter) && <Link href="/weed-spraying" className="btn-outline h-11">Clear</Link>}
      </form>

      {logs.rows.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface-raised p-4 text-ink-muted">
          {month || operatorFilter ? "No spraying records match those filters." : "No spraying has been logged yet. Use Log a spraying to add the first record."}
        </p>
      ) : (
        <>
          <p className="text-sm text-ink-muted">{logs.rows.length === 200 ? "The latest 200 records, newest first." : `${logs.rows.length} ${logs.rows.length === 1 ? "record" : "records"}, newest first.`}</p>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {logs.rows.map((l) => {
              const flagged = l.near_water || l.wind === "strong" || !l.dry_conditions || !l.ppe_worn;
              return (
                <li key={l.id}>
                  <FormDialog
                    title={`Spraying on ${fmtDmy(l.sprayed_on)}: ${l.site}`}
                    triggerClassName={`flex h-full min-h-36 w-full flex-col items-start gap-1.5 rounded-xl border bg-surface-raised p-4 text-left shadow-sm transition-shadow hover:shadow-md ${flagged ? "border-warn" : "border-line"}`}
                    label={
                      <>
                        <span className="font-semibold">{fmtDmy(l.sprayed_on)} at {l.start_time}</span>
                        <span className="text-sm">{l.site}</span>
                        <span className="text-sm text-ink-muted">{l.product}, {fmtNum(Number(l.area_m2))} m²</span>
                        <span className="text-sm text-ink-muted">Operator: {l.operator_name}</span>
                        {flagged && <span className="rounded bg-warn px-2 py-0.5 text-xs font-bold text-white">CHECK NOTES</span>}
                        <span className="mt-auto pt-1 text-sm text-brand-text underline">View record<span className="sr-only">: {fmtDmy(l.sprayed_on)}, {l.site}</span></span>
                      </>
                    }
                  >
                    <dl className="flex flex-col gap-2">
                      <Row label="Date and start time">{fmtDmy(l.sprayed_on)} at {l.start_time}</Row>
                      <Row label="Operator">{l.operator_name}{l.certificate_no ? ` (PA6 certificate ${l.certificate_no})` : ""}</Row>
                      <Row label="Site or location">{l.site}</Row>
                      <Row label="Weeds or reason">{l.target}</Row>
                      <Row label="Product">{l.product}{l.mapp_number ? ` (MAPP ${l.mapp_number})` : ""}</Row>
                      <Row label="Dose rate">{l.dose_rate}</Row>
                      <Row label="Amount of product used">{fmtNum(Number(l.amount_used))} {l.amount_unit}</Row>
                      {l.water_litres && <Row label="Water used">{fmtNum(Number(l.water_litres))} litres</Row>}
                      <Row label="Area treated">{fmtNum(Number(l.area_m2))} square metres</Row>
                      <Row label="Equipment">{l.equipment}</Row>
                      <Row label="Wind">{WIND[l.wind].label}{l.wind === "strong" ? " (too windy to spray safely)" : ""}</Row>
                      {l.temperature_c !== null && <Row label="Temperature">{l.temperature_c} °C</Row>}
                      <Row label="Dry, no rain expected">{yn(l.dry_conditions)}</Row>
                      <Row label="Near water, ditch or drain">{yn(l.near_water)}</Row>
                      <Row label="Correct PPE worn">{yn(l.ppe_worn)}</Row>
                      <Row label="Warning signs put up">{yn(l.signs_displayed)}</Row>
                      {l.notes && <Row label="Notes"><span className="whitespace-pre-line">{l.notes}</span></Row>}
                    </dl>
                    {isAdmin && (
                      <div className="mt-4 border-t border-line pt-3">
                        <p className="mb-2 text-sm text-ink-muted">Records of pesticide use must be kept. Delete only a test entry or a genuine mistake. This cannot be undone.</p>
                        <form action={deleteSprayLog.bind(null, l.id)}><button className="btn-outline">Delete this record</button></form>
                      </div>
                    )}
                  </FormDialog>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
