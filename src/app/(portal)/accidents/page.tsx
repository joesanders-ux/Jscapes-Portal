import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { FormDialog } from "@/components/FormDialog";
import { PERSON_TYPES, type Outcome, type PersonType, type ReportedFor } from "@/lib/accidents-shared";
import { AccidentForm } from "./AccidentForm";
import { ReviewForm } from "./ReviewForm";
import { deleteAccidentReport } from "./actions";

type Report = {
  id: string; occurred_at: Date; location: string; person_name: string; person_type: PersonType; description: string;
  injured: boolean; injury_details: string; treatment: string; emergency_services: boolean; witnesses: string;
  reported_at: Date; reporter: string | null; reviewed_at: Date | null; reviewer: string | null; review_note: string;
  form_version: number; reported_for: ReportedFor | null; public_involved: boolean | null; property_damaged: boolean | null; damage_details: string; outcome: Outcome;
};

const DONE: Record<string, string> = {
  reported: "Accident report submitted. An administrator has been told.",
  reviewed: "Review completed and saved with the report.",
  deleted: "The report was deleted.",
};
const ERRORS: Record<string, string> = { missing: "That report no longer exists, or it was already reviewed." };

type Review = { report_id: string; reviewed_at: Date; reviewer_name: string; discussion: string; next_steps: string; actions_required: string; reviewer_signature: string };
type Signer = { report_id: string; name: string; signature: string };

const fmt = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" }).format(d);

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
  const ids = rows.map((r) => r.id);
  const [reviewRows, signerRows] = ids.length === 0 ? [{ rows: [] as Review[] }, { rows: [] as Signer[] }] : await Promise.all([
    db().query<Review>(
      `SELECT report_id, reviewed_at, reviewer_name, discussion, next_steps, actions_required, reviewer_signature FROM accident_reviews WHERE report_id = ANY($1::uuid[])`,
      [ids]
    ),
    db().query<Signer>(
      `SELECT v.report_id, s.name, s.signature FROM accident_review_signatures s JOIN accident_reviews v ON v.id = s.review_id
        WHERE v.report_id = ANY($1::uuid[]) ORDER BY s.position`,
      [ids]
    ),
  ]);
  const reviewOf = new Map(reviewRows.rows.map((v) => [v.report_id, v]));
  const signersOf = (id: string) => signerRows.rows.filter((x) => x.report_id === id);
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
                <h3 className="text-lg font-semibold">{fmt(r.occurred_at)}</h3>
                <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  <div><dt className="font-medium">Status</dt><dd className="text-ink-muted">{r.reviewed_at ? "Reviewed" : "Awaiting review"}</dd></div>
                  <div><dt className="font-medium">Outcome</dt><dd className="text-ink-muted">{r.injured ? "Injury reported" : r.outcome === "damage_only" ? "No injury, damage only" : r.form_version >= 2 ? "No injury, near miss" : "No injury"}{r.emergency_services ? ". Emergency services were called" : ""}</dd></div>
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
                {r.reviewed_at && (() => {
                  const v = reviewOf.get(r.id);
                  if (!v) {
                    // Reviewed before the full review form existed: the short note is all there is.
                    return (
                      <p className="mt-1 text-sm text-ink-muted">
                        Reviewed by {r.reviewer ?? "an administrator"} on {fmt(r.reviewed_at!)}.{r.review_note && ` ${r.review_note}`}
                      </p>
                    );
                  }
                  return (
                    <section aria-label="Accidents and reporting review" className="mt-4 rounded border border-brand bg-brand-soft p-3">
                      <h4 className="font-semibold">Accidents and reporting review</h4>
                      <dl className="mt-2 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                        <div><dt className="font-medium">Date and time of review</dt><dd>{fmt(v.reviewed_at)}</dd></div>
                        <div><dt className="font-medium">Reviewer name</dt><dd>{v.reviewer_name}</dd></div>
                        <div className="sm:col-span-2"><dt className="font-medium">Recorded discussion</dt><dd className="whitespace-pre-line">{v.discussion}</dd></div>
                        <div className="sm:col-span-2"><dt className="font-medium">Next steps</dt><dd className="whitespace-pre-line">{v.next_steps}</dd></div>
                        <div className="sm:col-span-2"><dt className="font-medium">Actions required</dt><dd className="whitespace-pre-line">{v.actions_required}</dd></div>
                        <div className="sm:col-span-2">
                          <dt className="font-medium">Signature of those involved</dt>
                          <dd className="mt-1 flex flex-wrap gap-3">
                            {signersOf(r.id).map((x, i) => (
                              <figure key={i} className="rounded border border-line bg-white p-2">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={x.signature} alt={`Signature of ${x.name}`} width={200} height={70} className="h-[70px] w-[200px] object-contain" />
                                <figcaption className="mt-1 text-xs">{x.name}</figcaption>
                              </figure>
                            ))}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="font-medium">Reviewer signature</dt>
                          <dd className="mt-1">
                            <figure className="inline-block rounded border border-line bg-white p-2">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={v.reviewer_signature} alt={`Signature of ${v.reviewer_name}`} width={200} height={70} className="h-[70px] w-[200px] object-contain" />
                              <figcaption className="mt-1 text-xs">{v.reviewer_name}</figcaption>
                            </figure>
                          </dd>
                        </div>
                      </dl>
                    </section>
                  );
                })()}
                {isAdmin && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {!r.reviewed_at && (
                      <FormDialog label="Review" title="Accidents and reporting review" triggerClassName="btn-outline btn-sm">
                        <ReviewForm reportId={r.id} now={nowLondon()} reviewer={user.name} />
                      </FormDialog>
                    )}
                    <FormDialog label={<>Delete<span className="sr-only"> this report</span></>} title="Delete this report?" triggerClassName="btn-outline btn-sm">
                      <p className="mb-3 text-sm">
                        This permanently deletes the report, its review and signatures, and any notifications about it. It cannot be undone. Use it for test entries or mistakes only, because accident reports are a safety record.
                      </p>
                      <form action={deleteAccidentReport.bind(null, r.id)}>
                        <button className="btn-primary">Yes, delete this report</button>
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
