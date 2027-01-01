import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { FormDialog } from "@/components/FormDialog";
import { vanDates } from "@/lib/vans";
import { KEY_DATE_KINDS, DATE_STATUS, dateStatus, fmtDueDate, ukToday } from "@/lib/van-dates-shared";
import { CheckForm } from "../CheckForm";
import { DateForm, VanForm, WarrantyForm } from "../VanForms";
import { CHECK_SELECT, CheckCard, vanLabel, type CheckRow } from "../CheckCard";
import { setVanActive } from "../actions";

const DONE: Record<string, string> = {
  checked: "Van check submitted. Thank you.",
  added: "Vehicle added. Enter its road tax, MOT, service and insurance dates below.",
  updated: "Vehicle details saved.",
  date: "Date saved.",
  warranty: "Warranty saved.",
  warrantycleared: "Warranty cleared.",
  deactivated: "Vehicle deactivated. It is hidden from the check form and reminders, and its past checks are kept.",
  restored: "Vehicle restored to the active list.",
};

type Van = { id: string; registration: string; description: string; active: boolean };

export default async function VehiclePage({ params, searchParams }: { params: { id: string }; searchParams: { done?: string } }) {
  const user = await requireUser();
  // Vehicle records are for administrators. Staff are sent to "not found", the same as a missing vehicle.
  if (user.role !== "admin" || !/^[0-9a-f-]{36}$/i.test(params.id)) notFound();

  const van = (await db().query<Van>("SELECT id, registration, description, active FROM vans WHERE id = $1", [params.id])).rows[0];
  if (!van) notFound();

  const [dates, warrantyRow, checks] = await Promise.all([
    vanDates(van.id),
    db().query<{ provider: string; reference: string; start_date: string | null; details: string }>(
      "SELECT provider, reference, start_date::text AS start_date, details FROM van_warranty WHERE van_id = $1", [van.id]
    ),
    db().query<CheckRow>(`${CHECK_SELECT} WHERE c.van_id = $1 ORDER BY c.checked_at DESC LIMIT 100`, [van.id]),
  ]);
  const today = ukToday();
  const warranty = warrantyRow.rows[0];
  const wEnd = dates.find((x) => x.kind === "warranty")!;
  const wStatus = dateStatus(wEnd.due_date, today);
  const wLook = DATE_STATUS[wStatus.key];
  // Wording for a warranty: "Ends in 40 days", not "Due in 40 days".
  const wText = wStatus.key === "overdue" ? `Ended ${-wStatus.days!} ${wStatus.days === -1 ? "day" : "days"} ago` : wStatus.days === 0 ? "Ends today" : wStatus.days !== null ? `Ends in ${wStatus.days} ${wStatus.days === 1 ? "day" : "days"}` : "No end date set";
  const done = searchParams.done ? DONE[searchParams.done] : undefined;

  return (
    <div className="flex flex-col gap-6">
      <Link href="/vans" className="self-start text-sm text-brand-text underline">&larr; All vehicles</Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold">{van.description || "Make and model not added"}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md border border-line bg-white px-2.5 py-1 text-sm font-semibold tracking-wide">{van.registration}</span>
            <span className={`rounded border px-2 py-0.5 text-xs font-semibold ${van.active ? "border-brand-text text-brand-text" : "border-line text-ink-muted"}`}>
              {van.active ? "Active" : "Deactivated"}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {van.active && (
            <FormDialog label="Submit a check" title={`Submit a van check: ${van.registration}`} triggerClassName="btn-primary">
              <CheckForm vans={[{ id: van.id, label: vanLabel(van) }]} defaultVan={van.id} from="vehicle" />
            </FormDialog>
          )}
          <FormDialog label="Edit vehicle" title="Edit vehicle" triggerClassName="btn-outline">
            <VanForm vanId={van.id} registration={van.registration} description={van.description} />
          </FormDialog>
          <form action={setVanActive.bind(null, van.id, !van.active)}>
            <button className="btn-outline">{van.active ? "Deactivate" : "Reactivate"}</button>
          </form>
        </div>
      </div>

      {done && <p role="status" className="rounded border border-brand bg-brand-soft p-3 text-sm">{done}</p>}

      <section aria-labelledby="key-dates" className="flex flex-col gap-3">
        <h2 id="key-dates" className="text-xl font-semibold">Key dates</h2>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {KEY_DATE_KINDS.map((k) => {
            const d = dates.find((x) => x.kind === k.key)!;
            const st = dateStatus(d.due_date, today);
            const look = DATE_STATUS[st.key];
            return (
              <li key={k.key} className="flex flex-col gap-1 rounded-xl border border-line bg-surface-raised p-4 shadow-sm">
                <h3 className="text-sm font-semibold text-ink-muted">{k.label}</h3>
                <p className="text-lg font-semibold">{d.due_date ? fmtDueDate(d.due_date) : "Not set"}</p>
                <p className={`text-sm font-medium ${look.classes}`}><span aria-hidden="true">{look.symbol} </span>{st.text}</p>
                <p className="text-xs text-ink-muted">{d.reminders ? "Reminders: 14 days, 7 days and on the day" : "Reminders are off"}</p>
                <div className="mt-2">
                  <FormDialog label={d.due_date ? "Update" : "Set date"} title={`${k.label} due date`} triggerClassName="btn-sm">
                    <DateForm vanId={van.id} kind={k.key} label={k.label} due={d.due_date} reminders={d.reminders} />
                  </FormDialog>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="warranty" className="flex flex-col gap-3">
        <h2 id="warranty" className="text-xl font-semibold">Warranty</h2>
        <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface-raised p-4 shadow-sm">
          {!warranty && !wEnd.due_date ? (
            <p className="text-ink-muted">No warranty has been added for this vehicle.</p>
          ) : (
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div><dt className="text-ink-muted">Provider</dt><dd className="font-medium">{warranty?.provider || "Not added"}</dd></div>
              <div><dt className="text-ink-muted">Policy or reference</dt><dd className="font-medium">{warranty?.reference || "Not added"}</dd></div>
              <div><dt className="text-ink-muted">Starts</dt><dd className="font-medium">{warranty?.start_date ? fmtDueDate(warranty.start_date) : "Not added"}</dd></div>
              <div>
                <dt className="text-ink-muted">Ends</dt>
                <dd className="font-medium">{wEnd.due_date ? fmtDueDate(wEnd.due_date) : "Not set"}</dd>
                <dd className={`font-medium ${wLook.classes}`}><span aria-hidden="true">{wLook.symbol} </span>{wText}</dd>
                <dd className="text-xs text-ink-muted">{wEnd.reminders ? "Reminders: 14 days, 7 days and on the day" : "Reminders are off"}</dd>
              </div>
              {warranty?.details && <div className="sm:col-span-2"><dt className="text-ink-muted">Covers</dt><dd className="whitespace-pre-line">{warranty.details}</dd></div>}
            </dl>
          )}
          <div className="mt-1">
            <FormDialog label={warranty || wEnd.due_date ? "Update warranty" : "Add warranty"} title={`Warranty: ${van.registration}`} triggerClassName="btn-sm">
              <WarrantyForm vanId={van.id} provider={warranty?.provider ?? ""} reference={warranty?.reference ?? ""} start={warranty?.start_date ?? null}
                details={warranty?.details ?? ""} end={wEnd.due_date} reminders={wEnd.reminders} exists={Boolean(warranty || wEnd.due_date)} />
            </FormDialog>
          </div>
        </div>
      </section>

      <section aria-labelledby="past-checks" className="flex flex-col gap-3">
        <h2 id="past-checks" className="text-xl font-semibold">Previous checks</h2>
        {checks.rows.length === 0 ? (
          <p className="text-ink-muted">No checks have been recorded for this vehicle yet.</p>
        ) : (
          <>
            <p className="text-sm text-ink-muted">{checks.rows.length === 100 ? "The latest 100 checks, newest first." : "Newest first."}</p>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {checks.rows.map((c) => <CheckCard key={c.id} c={c} showVan={false} />)}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
