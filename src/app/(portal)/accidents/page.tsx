import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { FormDialog } from "@/components/FormDialog";
import { PERSON_TYPES, type Outcome, type PersonType, type ReportedFor } from "@/lib/accidents-shared";
import { AccidentForm } from "./AccidentForm";
import { markReviewed } from "./actions";

type Report = {
  id: string; occurred_at: Date; location: string; person_name: string; person_type: PersonType; description: string;
  injured: boolean; injury_details: string; treatment: string; emergency_services: boolean; witnesses: string;
  reported_at: Date; reporter: string | null; reviewed_at: Date | null; reviewer: string | null; review_note: string;
  form_version: number; reported_for: ReportedFor | null; public_involved: boolean | null; property_damaged: boolean | null; damage_details: string; outcome: Outcome;
};

const DONE: Record<string, string> = {
  reported: "Accident report submitted. An administrator has been told.",
  reviewed: "Marked as reviewed.",
};
const ERRORS: Record<string, string> = { missing: "That report no longer exists, or it was already reviewed." };

const fmt = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" }).format(d);
const field = "rounded border border-line bg-white px-3 py-2 font-normal";

/** The current London date and time as "YYYY-MM-DDTHH:mm", for the form's date box. */
function nowLondon(): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date()).map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

export default async function AccidentsPage({ searchParams }: { searchParams: { done?: string; error?: string } }) {
  const user = await requireUser();
  const isAdmin = user.role === "admin";

  // Administrators see every report. Everyone else sees the reports they made themselves.
  const { rows } = await db().query<Report>(
    `SELECT r.id, r.occurred_at, r.location, r.person_name, r.person_type, r.description, r.injured, r.injury_details, r.treatment,
            r.emergency_services, r.witnesses, r.reported_at, rb.name AS reporter, r.reviewed_at, rv.name AS reviewer, r.review_note,
            r.form_version, r.reported_for, r.public_involved, r.property_damaged, r.damage_details, r.outcome
       FROM accident_reports r
       LEFT JOIN users rb ON rb.id = r.reported_by
       LEFT JOIN users rv ON rv.id = r.reviewed_by
      WHERE $1 OR r.reported_by = $2
      ORDER BY r.occurred_at DESC LIMIT 200`,
    [isAdmin, user.id]
  );
  const waiting = rows.filter((r) => !r.reviewed_at).length;
  const done = searchParams.done ? DONE[searchParams.done] : undefined;
  const error = searchParams.error ? ERRORS[searchParams.error] : undefined;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 border-b border-line pb-4">
        <h1 className="text-2xl font-semibold">Accidents and Reporting</h1>
        <div>
          <FormDialog label="Report an accident" title="Report an accident" triggerClassName="btn-primary">
            <AccidentForm now={nowLondon()} />
          </FormDialog>
        </div>
      </div>

      {done && <p role="status" className="rounded border border-brand bg-brand-soft p-3 text-sm">{done}</p>}
      {error && <p role="alert" className="rounded border border-danger bg-white p-3 text-sm text-danger">{error}</p>}

      <section aria-labelledby="reports-heading" className="flex flex-col gap-4">
        <h2 id="reports-heading" className="text-lg font-semibold">
          {isAdmin ? "All accident reports" : "Your accident reports"}
          {isAdmin && waiting > 0 && <span className="ml-2 text-sm font-normal text-ink-muted">({waiting} awaiting review)</span>}
        </h2>
        {rows.length === 0 ? (
          <p className="text-ink-muted">{isAdmin ? "No accidents have been reported." : "You have not reported any accidents."}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {rows.map((r) => (
              <li key={r.id} className="rounded-lg border border-line bg-surface-raised p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-semibold">{fmt(r.occurred_at)}</h3>
                  <span className="rounded border border-line px-2 py-0.5 text-xs font-semibold">{r.injured ? "Injury reported" : r.outcome === "damage_only" ? "Damage only" : r.form_version >= 2 ? "Near miss" : "No injury"}</span>
                  <span className="rounded border border-line px-2 py-0.5 text-xs font-semibold">{r.reviewed_at ? "Reviewed" : "Awaiting review"}</span>
                  {r.emergency_services && <span className="rounded border border-line px-2 py-0.5 text-xs font-semibold">Emergency services called</span>}
                </div>
                <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  <div><dt className="font-medium">Where</dt><dd className="text-ink-muted">{r.location}</dd></div>
                  {r.form_version >= 2 && r.reported_for && <div><dt className="font-medium">Reported</dt><dd className="text-ink-muted">{r.reported_for === "self" ? "On their own behalf" : "On behalf of someone else"}</dd></div>}
                  {r.form_version >= 2 && <div><dt className="font-medium">Customer or member of the public involved</dt><dd className="text-ink-muted">{r.public_involved ? "Yes" : "No"}</dd></div>}
                  <div><dt className="font-medium">Person involved</dt><dd className="text-ink-muted">{r.person_name} ({PERSON_TYPES[r.person_type]})</dd></div>
                  <div className="sm:col-span-2"><dt className="font-medium">What happened</dt><dd className="whitespace-pre-line text-ink-muted">{r.description}</dd></div>
                  {r.form_version >= 2 && <div className="sm:col-span-2"><dt className="font-medium">Property or items damaged</dt><dd className="whitespace-pre-line text-ink-muted">{r.property_damaged ? `Yes: ${r.damage_details}` : "No"}</dd></div>}
                  {r.injured && <div className="sm:col-span-2"><dt className="font-medium">Injury</dt><dd className="whitespace-pre-line text-ink-muted">{r.injury_details}</dd></div>}
                  {r.treatment && <div className="sm:col-span-2"><dt className="font-medium">First aid or treatment</dt><dd className="whitespace-pre-line text-ink-muted">{r.treatment}</dd></div>}
                  {r.witnesses && <div className="sm:col-span-2"><dt className="font-medium">Witnesses</dt><dd className="text-ink-muted">{r.witnesses}</dd></div>}
                </dl>
                <p className="mt-3 text-xs text-ink-muted">Reported by {r.reporter ?? "a former member of staff"} on {fmt(r.reported_at)}</p>
                {r.reviewed_at && (
                  <p className="mt-1 text-sm text-ink-muted">
                    Reviewed by {r.reviewer ?? "an administrator"} on {fmt(r.reviewed_at)}.{r.review_note && ` ${r.review_note}`}
                  </p>
                )}
                {isAdmin && !r.reviewed_at && (
                  <div className="mt-3">
                    <FormDialog label="Mark as reviewed" title="Mark as reviewed" triggerClassName="btn-outline btn-sm">
                      <form action={markReviewed.bind(null, r.id)} className="flex flex-col gap-3">
                        <label className="flex flex-col gap-1 text-sm font-medium">Note (optional, for example what was done)
                          <textarea name="note" rows={3} maxLength={1000} className={field} />
                        </label>
                        <button className="self-start btn-primary">Mark as reviewed</button>
                      </form>
                    </FormDialog>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
