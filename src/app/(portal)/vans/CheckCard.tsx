import { FormDialog } from "@/components/FormDialog";
import { CHECK_ITEMS, CONDITIONS, type ConditionKey } from "@/lib/vans-shared";

export type CheckRow = {
  id: string; checked_at: Date; registration: string; description: string; checked_by: string | null; condition: ConditionKey; notes: string; tyre_pressure: string; flagged: boolean;
  images: { id: string; name: string }[];
  [k: string]: unknown;
};

/** The columns every list of checks needs. Add your own WHERE after it. */
export const CHECK_SELECT = `
  SELECT c.id, c.checked_at, v.registration, v.description, u.name AS checked_by, c.condition, c.notes,
         c.oil_ok, c.oil_note, c.tyres_ok, c.tyres_note, c.lights_ok, c.lights_note,
         c.dashboard_ok, c.dashboard_note, c.clean_ok, c.clean_note, c.tyre_pressure,
         (c.condition <> 'compliant' OR NOT (c.oil_ok AND c.tyres_ok AND c.lights_ok AND c.dashboard_ok AND c.clean_ok)) AS flagged,
         (SELECT COALESCE(json_agg(json_build_object('id', im.id, 'name', im.original_filename) ORDER BY im.created_at), '[]')
            FROM van_check_images im WHERE im.check_id = c.id) AS images
    FROM van_checks c
    JOIN vans v ON v.id = c.van_id
    LEFT JOIN users u ON u.id = c.checked_by`;

export const vanLabel = (v: { registration: string; description: string }) => (v.description ? `${v.registration} (${v.description})` : v.registration);
const fmtDateTime = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" }).format(d);

export function ConditionBadge({ condition }: { condition: ConditionKey }) {
  const c = CONDITIONS[condition];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${c.classes}`}>
      <span aria-hidden="true">{c.symbol}</span>
      {c.label} ({c.detail})
    </span>
  );
}

/**
 * One completed check, as a box. Every box in a list is the same height (the list is a grid and each box fills its
 * row), so they line up whatever was written in them. The whole box is a button that opens the full check as a
 * pop-up; anything that needs attention is marked in words as well as by its border.
 */
export function CheckCard({ c, showVan = true }: { c: CheckRow; showVan?: boolean }) {
  const when = `${fmtDateTime(c.checked_at)}${c.checked_by ? ` by ${c.checked_by}` : ""}`;
  return (
    <li>
      <FormDialog
        title={`${showVan ? `${vanLabel(c)}: ` : "Van check: "}${fmtDateTime(c.checked_at)}`}
        triggerClassName={`flex h-full min-h-36 w-full flex-col items-start gap-2 rounded-xl border bg-surface-raised p-4 text-left shadow-sm transition-shadow hover:shadow-md ${c.flagged ? "border-warn" : "border-line"}`}
        label={
          <>
            <span className="font-semibold">{showVan ? vanLabel(c) : fmtDateTime(c.checked_at)}</span>
            {showVan && <span className="text-sm text-ink-muted">{fmtDateTime(c.checked_at)}</span>}
            {c.checked_by && <span className="text-sm text-ink-muted">Checked by {c.checked_by}</span>}
            <ConditionBadge condition={c.condition} />
            {c.flagged && <span className="rounded bg-warn px-2 py-0.5 text-xs font-bold text-white">NEEDS ATTENTION</span>}
            {c.images.length > 0 && <span className="text-sm text-ink-muted">{c.images.length} {c.images.length === 1 ? "photo" : "photos"}</span>}
            <span className="mt-auto pt-1 text-sm text-brand-text underline">View check<span className="sr-only">: {vanLabel(c)}, {when}</span></span>
          </>
        }
      >
        <p className="mb-3 text-sm text-ink-muted">{vanLabel(c)}. {when}</p>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <ConditionBadge condition={c.condition} />
          {c.flagged && <span className="rounded bg-warn px-2 py-0.5 text-xs font-bold text-white">NEEDS ATTENTION</span>}
        </div>
        <ul className="flex flex-col gap-2">
          {CHECK_ITEMS.map((item) => {
            const ok = c[`${item.key}_ok`] as boolean;
            const note = c[`${item.key}_note`] as string;
            return (
              <li key={item.key} className="flex gap-2 text-sm">
                <span aria-hidden="true" className={ok ? "text-brand-text" : "font-bold text-danger"}>{ok ? "✓" : "✗"}</span>
                <span>
                  <span className={ok ? "" : "font-semibold text-danger"}>{item.label}: {ok ? "Yes" : "No"}</span>
                  {!ok && note && <span>. {note}</span>}
                </span>
              </li>
            );
          })}
        </ul>
        {c.tyre_pressure && <p className="mt-3 text-sm"><span className="font-semibold">Tyre pressure:</span> {c.tyre_pressure}</p>}
        {c.notes && <p className="mt-3 whitespace-pre-line text-sm"><span className="font-semibold">Notes:</span> {c.notes}</p>}
        {c.images.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-3" aria-label="Photos added to this check">
            {c.images.map((im, n) => (
              <li key={im.id}>
                <a href={`/vans/image/${im.id}`} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded border border-line bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/vans/image/${im.id}?size=thumb`} alt={`Photo ${n + 1} of ${c.images.length} added to the check for ${c.registration}`} loading="lazy" decoding="async" className="h-28 w-36 object-cover" />
                  <span className="sr-only"> (opens full size in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </FormDialog>
    </li>
  );
}
