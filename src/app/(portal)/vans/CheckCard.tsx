import { CHECK_ITEMS, CONDITIONS, type ConditionKey } from "@/lib/vans-shared";

export type CheckRow = {
  id: string; checked_at: Date; registration: string; description: string; checked_by: string | null; condition: ConditionKey; notes: string; flagged: boolean;
  [k: string]: unknown;
};

/** The columns every list of checks needs. Add your own WHERE after it. */
export const CHECK_SELECT = `
  SELECT c.id, c.checked_at, v.registration, v.description, u.name AS checked_by, c.condition, c.notes,
         c.oil_ok, c.oil_note, c.tyres_ok, c.tyres_note, c.lights_ok, c.lights_note,
         c.dashboard_ok, c.dashboard_note, c.clean_ok, c.clean_note,
         (c.condition <> 'compliant' OR NOT (c.oil_ok AND c.tyres_ok AND c.lights_ok AND c.dashboard_ok AND c.clean_ok)) AS flagged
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

/** One completed check. Ones that need attention start open; clean ones are collapsed so a list is quick to scan. */
export function CheckCard({ c, showVan = true }: { c: CheckRow; showVan?: boolean }) {
  return (
    <li className={`rounded-lg border bg-surface-raised ${c.flagged ? "border-warn" : "border-line"}`}>
      <details open={c.flagged}>
        <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 p-4">
          {showVan && <span className="font-semibold">{vanLabel(c)}</span>}
          <span className={showVan ? "text-sm text-ink-muted" : "font-semibold"}>{fmtDateTime(c.checked_at)}{c.checked_by ? ` by ${c.checked_by}` : ""}</span>
          <ConditionBadge condition={c.condition} />
          {c.flagged && <span className="rounded bg-warn px-2 py-0.5 text-xs font-bold text-white">NEEDS ATTENTION</span>}
        </summary>
        <div className="border-t border-line p-4">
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
          {c.notes && <p className="mt-3 whitespace-pre-line text-sm"><span className="font-semibold">Notes:</span> {c.notes}</p>}
        </div>
      </details>
    </li>
  );
}
