import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { FormDialog } from "@/components/FormDialog";
import { addDays, fmtShort, startOfWeek, todayLondon } from "@/lib/dates";
import { METRIC_KEYS, METRICS, RANGES, changeText, isRange, periodFor, type Metric } from "@/lib/manager-shared";
import { enquiriesConfigured, ghlConfigured, metricSource, serviceM8Configured, syncGhl, syncGhlEnquiries, syncServiceM8 } from "@/lib/manager";
import { saveFigures, syncNow } from "./actions";

type Search = { range?: string; done?: string; error?: string; open?: string };

const ERRORS: Record<string, string> = {
  day: "Enter a valid date.",
  future: "The date cannot be in the future.",
  number: "Enter whole numbers only, for example 12.",
  empty: "Enter at least one number. Boxes left empty are not changed.",
};
const DONE: Record<string, string> = { saved: "Figures saved.", synced: "ServiceM8 figures updated." };
const field = "rounded border border-line bg-white px-3 py-2 font-normal";
const fmtStamp = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" }).format(d);

export default async function ManagerPage({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  // Administrators only. Anyone else gets "not found", so the page does not even appear to exist.
  if (user.role !== "admin") notFound();

  const today = todayLondon();
  const range = isRange(searchParams.range) ? searchParams.range : "month";
  const period = periodFor(range, today);
  const ghl = ghlConfigured();
  const enq = enquiriesConfigured();
  const sm8 = serviceM8Configured();

  // Each connected source is asked again when it was last asked over an hour ago (a failed attempt counts, so a problem does not slow every view).
  type SyncRow = { name: string; last_attempt_at: Date | null; last_success_at: Date | null; last_error: string };
  const loadSync = async () => new Map((await db().query<SyncRow>("SELECT name, last_attempt_at, last_success_at, last_error FROM integration_sync")).rows.map((r) => [r.name, r]));
  let syncs = await loadSync();
  const stale = (name: string) => { const t = syncs.get(name)?.last_attempt_at; return !t || Date.now() - t.getTime() > 60 * 60 * 1000; };
  const due = [ghl && stale("ghl") ? syncGhl : null, enq && stale("ghl-enquiries") ? syncGhlEnquiries : null, sm8 && stale("servicem8") ? syncServiceM8 : null].filter((f): f is typeof syncGhl => f !== null);
  if (due.length > 0) {
    await Promise.all(due.map((f) => f()));
    syncs = await loadSync();
  }

  const { rows } = await db().query<{ metric: Metric; day: string; count: number }>(
    "SELECT metric, day::text AS day, count FROM manager_metric_days WHERE day BETWEEN $1::date AND $2::date",
    [period.prevFrom, period.to]
  );
  const sum = (m: Metric, from: string, to: string) => rows.filter((r) => r.metric === m && r.day >= from && r.day <= to).reduce((n, r) => n + r.count, 0);
  const recorded = (m: Metric) => rows.some((r) => r.metric === m && r.day >= period.from && r.day <= period.to);

  // Weeks (Monday to Sunday) that touch the period, with each figure's total for the days of that week inside the period.
  const weeks: { start: string; from: string; to: string }[] = [];
  for (let w = startOfWeek(period.from); w <= period.to; w = addDays(w, 7)) {
    weeks.push({ start: w, from: w < period.from ? period.from : w, to: addDays(w, 6) > period.to ? period.to : addDays(w, 6) });
  }
  const done = searchParams.done ? DONE[searchParams.done] : undefined;
  const error = searchParams.error === "sync" ? [syncs.get("ghl")?.last_error, syncs.get("ghl-enquiries")?.last_error, syncs.get("servicem8")?.last_error].filter(Boolean).join(" ") || "A connected system could not be reached." : searchParams.error ? ERRORS[searchParams.error] : undefined;
  const dialogOpen = searchParams.open === "1" && Boolean(error);
  const handMetrics = METRIC_KEYS.filter((m) => metricSource(m) === "manual");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 border-b border-line pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">Manager Dashboard</h1>
          <FormDialog label="Enter figures" title="Enter figures for a day" defaultOpen={dialogOpen} triggerClassName="btn-primary">
            {error && dialogOpen && <p role="alert" className="mb-3 rounded border border-danger bg-white p-3 text-sm text-danger">{error}</p>}
            <form action={saveFigures} className="flex flex-col gap-3">
              <input type="hidden" name="range" value={range} />
              <label className="flex flex-col gap-1 text-sm font-medium">Date
                <input type="date" name="day" required defaultValue={today} max={today} className={field} />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                {handMetrics.map((m) => (
                  <label key={m} className="flex flex-col gap-1 text-sm font-medium">{METRICS[m].label}
                    <input name={`m_${m}`} inputMode="numeric" pattern="[0-9]*" maxLength={6} placeholder="Leave empty to keep as is" autoComplete="off" className={field} />
                  </label>
                ))}
              </div>
              <p className="text-sm text-ink-muted">
                Entering a number for a day that already has one replaces it.
                {(ghl || enq || sm8) && " Figures that come from GoHighLevel or ServiceM8 are not entered here."}
              </p>
              <button className="self-start btn-primary">Save figures</button>
            </form>
          </FormDialog>
        </div>
        <nav aria-label="Period" className="flex flex-wrap items-center gap-2">
          <span className="seg">
            {(Object.keys(RANGES) as (keyof typeof RANGES)[]).map((r) => (
              <Link key={r} href={`/manager?range=${r}`} aria-current={r === range ? "page" : undefined} className="seg-item">{RANGES[r]}</Link>
            ))}
          </span>
          <span className="ml-2 text-sm text-ink-muted">{period.title}</span>
        </nav>
      </div>

      {done && <p role="status" className="rounded border border-brand bg-brand-soft p-3 text-sm">{done}</p>}
      {error && !dialogOpen && <p role="alert" className="rounded border border-danger bg-white p-3 text-sm text-danger">{error}</p>}

      <section aria-label="Totals" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {METRIC_KEYS.map((m) => {
          const now = sum(m, period.from, period.to);
          const before = sum(m, period.prevFrom, period.prevTo);
          const ch = changeText(now, before, period.prevTitle);
          const weekly = weeks.map((w) => sum(m, w.from, w.to));
          const max = Math.max(1, ...weekly);
          const source = { ghl: "From GoHighLevel", servicem8: "From ServiceM8", manual: "Entered by hand" }[metricSource(m)];
          return (
            <div key={m} className="flex flex-col gap-2 rounded-lg border border-line bg-surface-raised p-4">
              <h2 className="text-sm font-semibold text-ink-muted">{METRICS[m].label}</h2>
              <p className="text-4xl font-semibold leading-none">{recorded(m) || now > 0 ? now : "–"}</p>
              <p className="text-sm"><span aria-hidden="true">{ch.arrow}</span> {ch.text}{before === 0 && now === 0 && !recorded(m) ? " (nothing recorded)" : ""}</p>
              <div aria-hidden="true" className="flex h-10 items-end gap-0.5">
                {weekly.map((v, i) => <div key={i} className="flex-1 rounded-t bg-brand" style={{ height: `${Math.max(v > 0 ? 8 : 2, (v / max) * 100)}%` }} />)}
              </div>
              <p className="text-xs text-ink-muted">{source}</p>
            </div>
          );
        })}
      </section>

      <section aria-labelledby="weekly" className="flex flex-col gap-2">
        <h2 id="weekly" className="text-lg font-semibold">Week by week</h2>
        <div className="overflow-x-auto rounded-lg border border-line bg-surface-raised">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">Totals for each week, {period.title}</caption>
            <thead>
              <tr className="bg-brand-soft text-left">
                <th scope="col" className="px-3 py-2">Week starting</th>
                {METRIC_KEYS.map((m) => <th key={m} scope="col" className="px-3 py-2 text-right">{METRICS[m].label}</th>)}
              </tr>
            </thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w.start} className="border-t border-line">
                  <th scope="row" className="whitespace-nowrap px-3 py-2 text-left font-medium">{fmtShort(w.start)}</th>
                  {METRIC_KEYS.map((m) => {
                    const has = rows.some((r) => r.metric === m && r.day >= w.from && r.day <= w.to);
                    return <td key={m} className="px-3 py-2 text-right">{has ? sum(m, w.from, w.to) : "–"}</td>;
                  })}
                </tr>
              ))}
              <tr className="border-t border-line bg-surface font-semibold">
                <th scope="row" className="px-3 py-2 text-left">Total</th>
                {METRIC_KEYS.map((m) => <td key={m} className="px-3 py-2 text-right">{sum(m, period.from, period.to)}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-sm text-ink-muted">A dash means nothing has been recorded. A week at the edge of the period only counts the days inside it.</p>
      </section>

      <section aria-labelledby="sources" className="flex flex-col gap-3 rounded-lg border border-line bg-surface-raised p-4">
        <h2 id="sources" className="text-lg font-semibold">Where the figures come from</h2>
        {[
          { name: "ghl", title: "GoHighLevel", on: ghl, what: "Appointments booked: the appointments (not cancelled) on every calendar, counted on the day they start.", vars: "GHL_API_TOKEN and GHL_LOCATION_ID" },
          { name: "ghl-enquiries", title: "GoHighLevel enquiries", on: enq, what: "Enquiries received: the number of different people who got in touch each day by message, call, email or form.", vars: "GHL_ENQUIRIES_TOKEN (and GHL_LOCATION_ID)" },
          { name: "servicem8", title: "ServiceM8", on: sm8, what: `Visits completed: the visits staff checked in to and recorded time on.${ghl ? "" : " Appointments booked: the scheduled bookings."}`, vars: "SERVICEM8_API_KEY" },
        ].map((x) => {
          const st = syncs.get(x.name);
          return (
            <div key={x.name} className="flex flex-col gap-1 border-t border-line pt-3 first:border-t-0 first:pt-0">
              <h3 className="font-semibold">{x.title} <span className="text-sm font-normal text-ink-muted">({x.on ? "connected" : "not connected"})</span></h3>
              {x.on ? (
                <>
                  <p className="text-sm">{x.what}{st?.last_success_at ? ` Last updated ${fmtStamp(st.last_success_at)}.` : " Not updated yet."}</p>
                  {st?.last_error && <p role="alert" className="text-sm text-danger">The last update failed: {st.last_error}</p>}
                </>
              ) : (
                <p className="text-sm text-ink-muted">Not connected. To connect it, add <code className="rounded bg-surface px-1">{x.vars}</code> in the Railway variables and redeploy. Until then those figures are entered by hand.</p>
              )}
            </div>
          );
        })}
        {(ghl || enq || sm8) && (
          <form action={syncNow} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="range" value={range} />
            <button className="btn-outline btn-sm">Update now</button>
            <span className="text-sm text-ink-muted">They also refresh themselves about once an hour when this page is opened.</span>
          </form>
        )}
      </section>
    </div>
  );
}
