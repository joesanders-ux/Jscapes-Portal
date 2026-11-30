import Link from "next/link";
import { db } from "@/lib/db";
import { CATEGORIES, CHECKLISTS, isChecklist } from "@/lib/equipment-shared";
import { equipmentFormsDue, openFaults, recentEquipment } from "@/lib/equipment";
import { toDate } from "@/lib/dates";
import { AddEquipmentForm } from "./AddEquipmentForm";
import { CheckForm } from "./CheckForm";
import { logSparePart, reportFault, resolveFault } from "./actions";

const field = "rounded border border-line bg-white px-3 py-2 font-normal";
const primary = "self-start rounded bg-brand px-4 py-2 font-medium text-brand-ink hover:bg-brand-dark";
const uuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

const fmtYmd = (ymd: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(toDate(ymd));
const fmtDate = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/London" }).format(d);

type Item = { id: string; name: string; brand: string; model_serial: string };
/** "Hedge cutter (Stihl, HS 45)": brand and model/serial in brackets when they have been recorded. */
const label = (e: Item) => {
  const extra = [e.brand, e.model_serial].filter(Boolean).join(", ");
  return extra ? `${e.name} (${extra})` : e.name;
};

export type PanelParams = { panel?: string; form?: string; item?: string; n?: string };

/**
 * The dashboard at the top of Equipment Maintenance: four tiles, the open faults, and the panel opened by
 * "Complete a Check", "Log spare part", "New Equipment: Log here" or "Equipment Faulty: Log here".
 * Panels are opened by links (no JavaScript needed) and come back closed after a successful save.
 */
export async function EquipmentDashboard({ params, isAdmin }: { params: PanelParams; isAdmin: boolean }) {
  const [forms, faults, recent, itemsRes] = await Promise.all([
    equipmentFormsDue(),
    openFaults(),
    recentEquipment(),
    db().query<Item>("SELECT id, name, brand, model_serial FROM equipment WHERE active ORDER BY lower(name)"),
  ]);
  const items = itemsRes.rows;

  const nextDue = forms.reduce((min, f) => (f.due < min ? f.due : min), forms[0].due);
  const nextForms = forms.filter((f) => f.due === nextDue);
  const overdue = forms.filter((f) => f.overdue);
  const formNames = (list: typeof forms) => list.map((f) => CATEGORIES[f.form].label).join(", ");

  const item = uuid(params.item) && items.some((e) => e.id === params.item) ? params.item : undefined;
  const panel = ["check", "equipment", "fault", "spare"].includes(params.panel ?? "") ? params.panel : undefined;
  const key = `${params.panel ?? ""}-${params.form ?? ""}-${params.item ?? ""}-${params.n ?? ""}`;
  const tile = "flex flex-col gap-1 rounded-lg border bg-surface-raised p-4";
  const big = "text-3xl font-semibold leading-tight";
  const logBtn = "mt-2 self-start rounded bg-header px-4 py-2 text-sm font-medium text-header-ink hover:opacity-90";

  return (
    <section aria-labelledby="eq-dash" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="eq-dash" className="text-xl font-semibold">Dashboard</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/equipment?panel=check#panel" className="rounded bg-brand px-5 py-2.5 font-medium text-brand-ink hover:bg-brand-dark">Complete a Check</Link>
          {/* "Log spare part": pick any piece of equipment from the drop-down. Rebuilt on every page change so it closes. */}
          <details key={key} className="group relative">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded border border-line bg-white px-5 py-2.5 font-medium hover:bg-brand-soft [&::-webkit-details-marker]:hidden">
              Log spare part <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-180">▾</span>
            </summary>
            <div className="absolute left-0 z-30 mt-1 max-h-72 w-72 max-w-[calc(100vw-2rem)] sm:left-auto sm:right-0 overflow-y-auto rounded border border-line bg-white p-1 shadow-lg">
              {items.length === 0 ? (
                <p className="p-3 text-sm text-ink-muted">No equipment has been added yet.</p>
              ) : (
                <ul>
                  {items.map((e) => (
                    <li key={e.id}>
                      <Link href={`/equipment?panel=spare&item=${e.id}#panel`} className="block rounded px-3 py-2 text-sm hover:bg-brand-soft">{label(e)}</Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </details>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className={`${tile} border-line`}>
          <h3 className="text-sm text-ink-muted">Next Equipment Check</h3>
          <p className={big}>{fmtYmd(nextDue)}</p>
          <p className="text-sm">{formNames(nextForms)}</p>
          <p className="text-xs text-ink-muted">Each of the three checks is due once a month.</p>
        </div>

        <div className={`${tile} ${overdue.length > 0 ? "border-warn bg-white" : "border-line"}`}>
          <h3 className="text-sm text-ink-muted">Equipment Checks Overdue</h3>
          <p className={`${big} ${overdue.length > 0 ? "text-warn" : ""}`}>{overdue.length}</p>
          <p className="text-sm">{overdue.length > 0 ? `Overdue: ${formNames(overdue)}` : "All checks are up to date"}</p>
        </div>

        <div className={`${tile} border-line`}>
          <h3 className="text-sm text-ink-muted">New Equipment</h3>
          <p className={big}>{recent.length}</p>
          <p className="text-sm">{recent.length === 0 ? "None added in the last 30 days" : `Added in the last 30 days: ${recent.slice(0, 3).map((r) => r.name).join(", ")}${recent.length > 3 ? ` and ${recent.length - 3} more` : ""}`}</p>
          <Link href="/equipment?panel=equipment#panel" className={logBtn}>Log here</Link>
        </div>

        <div className={`${tile} ${faults.length > 0 ? "border-warn bg-white" : "border-line"}`}>
          <h3 className="text-sm text-ink-muted">Equipment Faulty</h3>
          <p className={`${big} ${faults.length > 0 ? "text-warn" : ""}`}>{faults.length}</p>
          <p className="text-sm">{faults.length === 0 ? "No faults reported" : `Faulty: ${[...new Set(faults.map((f) => f.name))].slice(0, 3).join(", ")}${new Set(faults.map((f) => f.name)).size > 3 ? " and more" : ""}`}</p>
          <Link href="/equipment?panel=fault#panel" className={logBtn}>Log here</Link>
        </div>
      </div>

      {faults.length > 0 && (
        <section aria-labelledby="open-faults" className="rounded-lg border border-warn bg-white p-4">
          <h3 id="open-faults" className="font-semibold text-warn">Open faults ({faults.length})</h3>
          <ul className="mt-2 flex flex-col gap-3">
            {faults.map((f) => (
              <li key={f.id} className="flex flex-col gap-2 border-t border-line pt-2 text-sm first:border-t-0 first:pt-0">
                <p><span className="font-medium">{f.name}</span> <span className="text-ink-muted">reported {fmtDate(f.reported_at)}{f.reported_by ? ` by ${f.reported_by}` : ""}</span></p>
                <p className="whitespace-pre-line">{f.description}</p>
                {isAdmin && (
                  <form action={resolveFault.bind(null, f.id)} className="flex flex-wrap items-end gap-2">
                    <label className="flex min-w-0 flex-1 basis-56 flex-col gap-1 text-xs font-medium">What was done (optional)
                      <input name="note" maxLength={500} className={field} />
                    </label>
                    <button className="rounded border border-line px-3 py-2 text-sm hover:bg-brand-soft">Mark as fixed<span className="sr-only">: {f.name}</span></button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {panel && (
        <section id="panel" key={key} aria-labelledby="panel-title" className="scroll-mt-4 rounded-lg border border-brand bg-surface-raised p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 id="panel-title" className="text-lg font-semibold">
              {panel === "check" ? "Complete a Check" : panel === "equipment" ? "Log new equipment" : panel === "fault" ? "Log a faulty piece of equipment" : "Log a spare part"}
            </h3>
            <Link href="/equipment" className="rounded border border-line bg-white px-3 py-1.5 text-sm hover:bg-brand-soft">Close<span className="sr-only"> this panel</span></Link>
          </div>

          {panel === "check" && (
            <div className="mt-3 flex flex-col gap-4">
              <p className="text-sm text-ink-muted">Which check are you doing?</p>
              <div className="grid gap-3 sm:grid-cols-3">
                {CHECKLISTS.map((k) => {
                  const f = forms.find((x) => x.form === k)!;
                  const selected = params.form === k;
                  return (
                    <Link
                      key={k}
                      href={`/equipment?panel=check&form=${k}${item ? `&item=${item}` : ""}#panel`}
                      aria-current={selected ? "true" : undefined}
                      className={`flex min-h-11 flex-col rounded-lg border px-4 py-3 ${selected ? "border-brand-text bg-brand-soft" : "border-line bg-white hover:bg-brand-soft"}`}
                    >
                      <span className="font-semibold">{CATEGORIES[k].label}{selected && <span className="sr-only"> (selected)</span>}</span>
                      <span className="text-xs text-ink-muted">{f.overdue ? "Overdue" : f.doneThisMonth ? "Done this month" : "Not done this month"}</span>
                    </Link>
                  );
                })}
              </div>
              {isChecklist(params.form) ? (
                items.length === 0 ? (
                  <p className="text-sm text-ink-muted">There is no equipment to check yet.</p>
                ) : (
                  <CheckForm key={key} checklist={params.form} equipment={items.map((e) => ({ id: e.id, label: label(e) }))} defaultEquipment={item} />
                )
              ) : null}
            </div>
          )}

          {panel === "equipment" && (
            <div className="mt-3 flex flex-col gap-3">
              <p className="text-sm text-ink-muted">Add a new piece of equipment. Everyone is notified when it is added.</p>
              <AddEquipmentForm key={key} from="dashboard" />
            </div>
          )}

          {panel === "fault" && (
            <form action={reportFault} className="mt-3 flex flex-col gap-3">
              <p className="text-sm text-ink-muted">Tell us which equipment is faulty and what is wrong. Administrators are notified.</p>
              <label className="flex flex-col gap-1 text-sm font-medium">Equipment
                <select name="equipment" required defaultValue={item ?? ""} className={field}>
                  <option value="" disabled>Choose equipment</option>
                  {items.map((e) => <option key={e.id} value={e.id}>{label(e)}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">What is wrong?
                <textarea name="description" required rows={3} maxLength={2000} className={field} />
              </label>
              <button className={primary}>Report fault</button>
            </form>
          )}

          {panel === "spare" && (
            <form action={logSparePart} className="mt-3 flex flex-col gap-3">
              <p className="text-sm text-ink-muted">Add a spare part to a piece of equipment&rsquo;s spare parts list. It is saved with today&rsquo;s date and your name.</p>
              <label className="flex flex-col gap-1 text-sm font-medium">Equipment
                <select name="equipment" required defaultValue={item ?? ""} className={field}>
                  <option value="" disabled>Choose equipment</option>
                  {items.map((e) => <option key={e.id} value={e.id}>{label(e)}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">Spare part
                <input name="part" required maxLength={300} placeholder="For example: spark plug, 2 x chain" className={field} />
              </label>
              <button className={primary}>Log spare part</button>
            </form>
          )}
        </section>
      )}
    </section>
  );
}
