import type { ReactNode } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CATEGORIES, CHECKLISTS, ITEMS, MAX_EQUIPMENT_IMAGES, MAX_EQUIPMENT_MANUALS, MAX_EQUIPMENT_UPLOAD_BYTES, RESULT_LABEL, isCategory, isItemKey, type CategoryKey, type Result } from "@/lib/equipment-shared";
import { MAX_IMAGE_BYTES, MAX_UPLOAD_BYTES } from "@/lib/job-images-shared";
import { MAX_PDF_BYTES, storageConfigured } from "@/lib/storage";
import { FormDialog, PanelDialog } from "@/components/FormDialog";
import { EquipmentDashboard } from "./EquipmentDashboard";
import { setEquipmentActive, updateEquipment, updateSpareParts } from "./actions";

type Search = { count?: string; edit?: string; panel?: string; form?: string; item?: string; q?: string; open?: string; n?: string; tab?: string; equipment?: string; category?: string; month?: string; issues?: string; error?: string; done?: string };

const ERRORS: Record<string, string> = {
  name: "Enter a name for the equipment.",
  category: "Choose a category.",
  missing: "That equipment no longer exists.",
  chooseequipment: "Choose the equipment first.",
  sparepart: "Enter the spare part.",
  sparefull: "That item's spare parts list is full (2000 characters). Remove some lines in its Equipment list entry first.",
  faultdesc: "Describe what is wrong.",
  toobig: `That file is too big. Each manual must be ${MAX_PDF_BYTES / 1024 / 1024} MB or smaller.`,
  notpdf: "One of the files is not a PDF. Manuals must be PDF files. Nothing was saved.",
  storage: "File storage is not set up yet, so manuals and pictures cannot be uploaded. The equipment can still be added without them.",
  manualmany: `An item can have up to ${MAX_EQUIPMENT_MANUALS} manuals. Remove some first, or add fewer. Nothing was saved.`,
  manualtotal: `Those files are too large together (the limit is ${MAX_EQUIPMENT_UPLOAD_BYTES / 1024 / 1024} MB at a time for manuals and pictures). Nothing was saved.`,
  imgmany: `An item can have up to ${MAX_EQUIPMENT_IMAGES} pictures. Remove some first, or add fewer. Nothing was saved.`,
  imgtotal: `Those pictures are too large together (the limit is ${MAX_UPLOAD_BYTES / 1024 / 1024} MB at a time). Nothing was saved.`,
  imgbig: `One of the pictures is too large. The limit is ${MAX_IMAGE_BYTES / 1024 / 1024} MB per picture. Nothing was saved.`,
  imgbad: "One of the files is not a usable JPEG, PNG or WebP picture. Nothing was saved.",
};
const DONE: Record<string, string> = {
  checked: "Equipment check submitted. Thank you.",
  checkedmany: "Equipment check submitted for each piece of equipment you chose. Thank you.",
  added: "Equipment added. It now appears in the check form and the monthly reminders.",
  updated: "Equipment details saved.",
  archived: "Equipment archived. It is hidden from the check form and reminders, and its past checks are kept.",
  restored: "Equipment restored from the archive.",
  spare: "Spare parts saved.",
  sparelogged: "Spare part logged against the equipment.",
  faultlogged: "Fault reported. Administrators have been notified.",
  faultfixed: "Fault marked as fixed. It stays on record.",
};

const uuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);
const fmtDateTime = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" }).format(d);
const fmtDate = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/London" }).format(d);
const field = "rounded border border-line bg-white px-3 py-2 font-normal";
/** The History filter boxes: all the same height, filling their column. */
const filterBox = "h-10 w-full rounded border border-line bg-white px-3 font-normal";
const primary = "self-start btn-primary";
const small = "btn-sm";
/** "Hedge cutter (Stihl, HS 45)": brand and model/serial in brackets when they have been recorded. */
const equipmentLabel = (e: { name: string; brand?: string; model_serial: string }) => {
  const extra = [e.brand, e.model_serial].filter(Boolean).join(", ");
  return extra ? `${e.name} (${extra})` : e.name;
};

const TABS = [
  { id: "history", label: "History" },
  { id: "assets", label: "Equipment list" },
];

export default async function EquipmentPage({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const isAdmin = user.role === "admin";
  const tab = TABS.some((t) => t.id === searchParams.tab) ? searchParams.tab! : "history";
  const error = searchParams.error ? ERRORS[searchParams.error] : undefined;
  const done = searchParams.done === "checked" && Number(searchParams.count) > 1 ? DONE.checkedmany : searchParams.done ? DONE[searchParams.done] : undefined;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Equipment Maintenance</h1>

      <hr className="border-line" />

      <EquipmentDashboard params={searchParams} isAdmin={isAdmin} error={error}>
        {/* While a pop-up form is open the error is shown inside it, so it is not hidden behind the dimmed page. */}
        {error && !["check", "equipment", "fault", "spare"].includes(searchParams.panel ?? "") && <p role="alert" className="rounded border border-danger bg-white p-3 text-sm text-danger">{error}</p>}
        {done && <p role="status" className="rounded border border-brand bg-brand-soft p-3 text-sm">{done}</p>}
      </EquipmentDashboard>

      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-line">
        <nav aria-label="Equipment maintenance sections" className="flex gap-2 overflow-x-auto">
          {TABS.map((t) => (
            <Link
              key={t.id}
              href={`/equipment?tab=${t.id}`}
              aria-current={tab === t.id ? "page" : undefined}
              className={`whitespace-nowrap border-b-4 px-4 py-2 text-sm font-medium ${tab === t.id ? "border-brand text-ink" : "border-transparent text-ink-muted hover:text-ink"}`}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        {tab === "assets" && (
          <form method="get" role="search" className="flex items-center gap-2 pb-1.5">
            <input type="hidden" name="tab" value="assets" />
            <label className="sr-only" htmlFor="eq-search">Search equipment</label>
            <input id="eq-search" type="search" name="q" defaultValue={(searchParams.q ?? "").trim().slice(0, 100)} maxLength={100} placeholder="Search equipment" autoComplete="off" className={`${field} w-44 py-1.5 text-sm sm:w-56`} />
            <button className="btn-primary px-4 py-1.5 text-sm">Search</button>
            {(searchParams.q ?? "").trim() && <Link href="/equipment?tab=assets" className="btn-outline px-4 py-1.5 text-sm">Clear</Link>}
          </form>
        )}
      </div>

      {tab === "history" && <HistoryTab search={searchParams} />}
      {tab === "assets" && <AssetsTab isAdmin={isAdmin} q={(searchParams.q ?? "").trim().slice(0, 100)} openId={searchParams.open} editId={searchParams.edit} nonce={searchParams.n ?? ""} />}
    </div>
  );
}

type CheckRow = {
  id: string; checked_at: Date; name: string; brand: string; model_serial: string; category: CategoryKey; checked_by: string | null; notes: string; flagged: boolean;
  images: { id: string; name: string }[];
  items: { key: string; result: Result; note: string }[];
};

async function HistoryTab({ search }: { search: Search }) {
  const equipmentFilter = uuid(search.equipment) ? search.equipment : null;
  const categoryFilter = isCategory(search.category) ? search.category : null;
  const monthFilter = /^\d{4}-(0[1-9]|1[0-2])$/.test(search.month ?? "") ? `${search.month}-01` : null;
  const issuesOnly = search.issues === "1";

  const [listRes, checksRes] = await Promise.all([
    db().query<{ id: string; name: string; brand: string; model_serial: string }>("SELECT id, name, brand, model_serial FROM equipment ORDER BY lower(name)"),
    db().query<CheckRow>(
      `SELECT c.id, c.checked_at, c.notes, e.name, e.brand, e.model_serial, COALESCE(c.checklist, e.category) AS category, u.name AS checked_by,
              COALESCE(bool_or(i.result = 'no'), false) AS flagged,
              COALESCE(json_agg(json_build_object('key', i.item_key, 'result', i.result, 'note', i.note)) FILTER (WHERE i.item_key IS NOT NULL), '[]') AS items,
              (SELECT COALESCE(json_agg(json_build_object('id', im.id, 'name', im.original_filename) ORDER BY im.created_at), '[]')
                 FROM equipment_check_images im WHERE im.check_id = c.id) AS images
         FROM equipment_checks c
         JOIN equipment e ON e.id = c.equipment_id
         LEFT JOIN users u ON u.id = c.checked_by
         LEFT JOIN equipment_check_items i ON i.check_id = c.id
        WHERE ($1::uuid IS NULL OR c.equipment_id = $1)
          AND ($2::text IS NULL OR COALESCE(c.checklist, e.category) = $2)
          AND ($3::date IS NULL OR ((c.checked_at AT TIME ZONE 'Europe/London') >= $3::date
                                AND (c.checked_at AT TIME ZONE 'Europe/London') <  $3::date + interval '1 month'))
        GROUP BY c.id, e.id, u.id
       HAVING (NOT $4::boolean OR COALESCE(bool_or(i.result = 'no'), false))
        ORDER BY c.checked_at DESC
        LIMIT 100`,
      [equipmentFilter, categoryFilter, monthFilter, issuesOnly]
    ),
  ]);
  const checks = checksRes.rows;

  return (
    <>
      <form method="get" className="flex w-full flex-col gap-3 rounded-lg border border-line bg-surface-raised p-4">
        <input type="hidden" name="tab" value="history" />
        <div className="flex w-full flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium">Equipment
            <select name="equipment" defaultValue={equipmentFilter ?? ""} className={filterBox}>
              <option value="">All equipment</option>
              {listRes.rows.map((e) => <option key={e.id} value={e.id}>{equipmentLabel(e)}</option>)}
            </select>
          </label>
          {/* Checklist and month sit side by side under the equipment drop-down. */}
          <div className="grid grid-cols-2 gap-3 [&_input]:w-full [&_select]:w-full">
            <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">Checklist
              <select name="category" defaultValue={categoryFilter ?? ""} className={filterBox}>
                <option value="">All checklists</option>
                {CHECKLISTS.map((k) => <option key={k} value={k}>{CATEGORIES[k].label}</option>)}
              </select>
            </label>
            <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">Month
              <input type="month" name="month" defaultValue={search.month ?? ""} className={filterBox} />
            </label>
          </div>
        </div>
        <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
            <input type="checkbox" name="issues" value="1" defaultChecked={issuesOnly} className="h-5 w-5 accent-brand-text" />
            Needs attention only
          </label>
          <div className="flex gap-2">
            <button className="btn-primary h-10 min-w-20 px-4 py-0">Filter</button>
            <Link href="/equipment?tab=history" className="btn-outline h-10 min-w-20 px-4 py-0">Clear</Link>
          </div>
        </div>
      </form>

      <p className="text-sm text-ink-muted" role="status">
        {checks.length === 0 ? "No checks match." : `Showing ${checks.length} check${checks.length === 1 ? "" : "s"}, newest first${checks.length === 100 ? " (the latest 100; narrow the filter to see others)" : ""}.`}
      </p>

      <ul className="flex flex-col gap-3">
        {checks.map((c) => {
          // Show the answers in the category's checklist order.
          const order: readonly string[] = CATEGORIES[c.category].items;
          const answers = [...c.items].filter((i) => isItemKey(i.key)).sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
          return (
            <li key={c.id} className={`rounded-lg border bg-surface-raised ${c.flagged ? "border-warn" : "border-line"}`}>
              {/* Checks that need attention start open; clean ones are collapsed so the list is quick to scan. */}
              <details open={c.flagged}>
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-x-3 gap-y-2 p-4">
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="flex flex-wrap items-baseline gap-x-3">
                      <span className="font-semibold">{CATEGORIES[c.category].label}</span>
                      <span className="text-sm text-ink-muted">{fmtDateTime(c.checked_at)}{c.checked_by ? ` by ${c.checked_by}` : ""}</span>
                    </span>
                    <span className="text-sm">{equipmentLabel(c)}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {c.images.length > 0 && <span className="text-sm text-ink-muted">{c.images.length} {c.images.length === 1 ? "photo" : "photos"}</span>}
                    {c.flagged
                      ? <span className="rounded bg-warn px-2 py-0.5 text-xs font-bold text-white">NEEDS ATTENTION</span>
                      : <span className="rounded border border-brand-text px-2 py-0.5 text-xs font-semibold text-brand-text"><span aria-hidden="true">✓</span> Submitted</span>}
                  </span>
                </summary>
                <div className="border-t border-line p-4">
                  <ul className="flex flex-col gap-2">
                    {answers.map((a) => {
                      const key = a.key as keyof typeof ITEMS;
                      const mark = a.result === "yes" ? "✓" : a.result === "no" ? "✗" : "–";
                      return (
                        <li key={a.key} className="flex gap-2 text-sm">
                          <span aria-hidden="true" className={a.result === "yes" ? "text-brand-text" : a.result === "no" ? "font-bold text-danger" : "text-ink-muted"}>{mark}</span>
                          <span>
                            <span className={a.result === "no" ? "font-semibold text-danger" : ""}>{ITEMS[key].label}: {RESULT_LABEL[a.result]}</span>
                            {a.result === "no" && a.note && a.note !== c.notes.slice(0, 500) && <span>. {a.note}</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  {c.notes && <p className="mt-3 whitespace-pre-line text-sm"><span className="font-semibold">Notes:</span> {c.notes}</p>}
                  {c.images.length > 0 && (
                    <ul className="mt-3 flex flex-wrap gap-3" aria-label="Photos added with the notes">
                      {c.images.map((im, n) => (
                        <li key={im.id}>
                          <a href={`/equipment/image/${im.id}`} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded border border-line bg-white">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={`/equipment/image/${im.id}?size=thumb`} alt={`Photo ${n + 1} of ${c.images.length} added with the notes for ${c.name}`} loading="lazy" decoding="async" className="h-28 w-36 object-cover" />
                            <span className="sr-only"> (opens full size in a new tab)</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/**
 * One tick-box section of the Edit details form. Ticking the box shows that section's fields (pure CSS: the box comes
 * first so the fields can follow it with "peer-checked"). The fields stay in the form when hidden, so anything left
 * unticked is saved exactly as it was. The tick-box has no name, so it is not submitted itself.
 */
function EditSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 rounded border border-line bg-white px-3">
      <input id={id} type="checkbox" className="peer h-5 w-5 accent-brand-text" />
      <label htmlFor={id} className="flex min-h-11 flex-1 cursor-pointer items-center text-sm font-medium">Change {title.charAt(0).toLowerCase() + title.slice(1)}</label>
      <div className="hidden w-full basis-full flex-col gap-3 border-t border-line py-3 peer-checked:flex">{children}</div>
    </div>
  );
}

type Asset = {
  id: string; name: string; category: CategoryKey; brand: string; model_serial: string; spare_parts: string; notes: string;
  manuals: { id: string; name: string; size: number }[]; active: boolean; last_checked: Date | null; check_count: number;
  spare_parts_updated_at: Date | null; spare_parts_updated_by_name: string | null; images: { id: string; name: string }[];
};

async function AssetsTab({ isAdmin, openId, editId, q, nonce }: { isAdmin: boolean; openId?: string; editId?: string; q: string; nonce: string }) {
  // Staff see the active equipment. Admins also see archived items so they can restore them.
  const { rows } = await db().query<Asset>(
    `SELECT e.id, e.name, e.category, e.brand, e.model_serial, e.spare_parts, e.notes, e.active,
            (SELECT COALESCE(json_agg(json_build_object('id', m.id, 'name', m.original_filename, 'size', m.size_bytes) ORDER BY m.created_at), '[]')
               FROM equipment_manuals m WHERE m.equipment_id = e.id) AS manuals,
            e.spare_parts_updated_at, su.name AS spare_parts_updated_by_name,
            (SELECT COALESCE(json_agg(json_build_object('id', im.id, 'name', im.original_filename) ORDER BY im.created_at), '[]')
               FROM equipment_images im WHERE im.equipment_id = e.id) AS images,
            (SELECT max(c.checked_at) FROM equipment_checks c WHERE c.equipment_id = e.id) AS last_checked,
            (SELECT count(*)::int FROM equipment_checks c WHERE c.equipment_id = e.id) AS check_count
       FROM equipment e
       LEFT JOIN users su ON su.id = e.spare_parts_updated_by
      WHERE (e.active OR $1::boolean)
        AND ($2 = '' OR e.name ILIKE $2 OR e.brand ILIKE $2 OR e.model_serial ILIKE $2 OR e.spare_parts ILIKE $2 OR e.notes ILIKE $2)
      ORDER BY e.active DESC, lower(e.name)`,
    // The search text is escaped so that % and _ typed by a person match themselves, not "anything".
    [isAdmin, q ? `%${q.replace(/[\\%_]/g, "\\$&")}%` : ""]
  );
  const total = (await db().query<{ n: number }>("SELECT count(*)::int AS n FROM equipment WHERE active OR $1::boolean", [isAdmin])).rows[0].n;

  const renderItem = (e: Asset) => (
                  <li key={`${e.id}-${nonce}`} id={`item-${e.id}`} className="relative rounded-lg border border-line bg-surface-raised">
                    {/* One line per item; the full details open underneath. Native details/summary, so it also works from the keyboard. */}
                    <details open={openId === e.id || editId === e.id || (q !== "" && rows.length === 1)} className="group">
                    <summary className={`flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 py-3 pl-4 [&::-webkit-details-marker]:hidden ${isAdmin ? "pr-14" : "pr-4"}`}>
                      <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-90">▸</span>
                      <h3 className="font-semibold">{e.name}</h3>
                      {e.brand && <span className="text-sm text-ink-muted">{e.brand}</span>}
                      {!e.active && <span className="rounded border border-line px-2 py-0.5 text-xs font-semibold text-ink-muted">Archived</span>}
                      <span className="ml-auto flex flex-wrap gap-x-3 text-xs text-ink-muted">
                        {e.manuals.length > 0 && <span>{e.manuals.length} {e.manuals.length === 1 ? "manual" : "manuals"}</span>}
                        {e.images.length > 0 && <span>{e.images.length} {e.images.length === 1 ? "picture" : "pictures"}</span>}
                        {e.last_checked && <span>Last checked {fmtDate(e.last_checked)}</span>}
                        {e.check_count > 0 && <span className="rounded-full border border-line bg-white px-2.5 py-0.5 font-semibold text-ink">Checked {e.check_count} {e.check_count === 1 ? "time" : "times"}</span>}
                      </span>
                    </summary>
                    <div className="border-t border-line p-4">
                    <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[10rem_1fr]">
                      <dt className="text-ink-muted">Brand</dt>
                      <dd>{e.brand || "Not recorded"}</dd>
                      <dt className="text-ink-muted">Model / serial number</dt>
                      <dd>{e.model_serial || "Not recorded"}</dd>
                      {e.spare_parts && (
                      <>
                      <dt className="text-ink-muted">Spare parts</dt>
                      <dd>
                        <span className="whitespace-pre-line">{e.spare_parts}</span>
                        {e.spare_parts_updated_at && (
                          <span className="block text-xs text-ink-muted">
                            Updated {fmtDate(e.spare_parts_updated_at)}{e.spare_parts_updated_by_name ? ` by ${e.spare_parts_updated_by_name}` : ""}
                          </span>
                        )}
                        {/* Anyone signed in can keep the spare parts up to date; it changes nothing else. */}
                        {(e.active || isAdmin) && (
                          <div className="mt-1">
                            <FormDialog label={<>Edit spare parts<span className="sr-only"> for {e.name}</span></>} title={`Spare parts: ${e.name}`} triggerClassName="text-brand-text underline">
                              <form action={updateSpareParts.bind(null, e.id)} className="flex flex-col gap-3">
                              <label className="flex flex-col gap-1 font-medium">Spare parts for {e.name}
                                <textarea name="spare_parts" rows={3} maxLength={2000} defaultValue={e.spare_parts} className={field} />
                              </label>
                              <button className={`${primary} text-sm`}>Save spare parts</button>
                            </form>
                            </FormDialog>
                          </div>
                        )}
                      </dd>
                      </>
                      )}
                      <dt className="text-ink-muted">{e.manuals.length > 1 ? "Manuals" : "Manual"}</dt>
                      <dd>
                        {e.manuals.length === 0 ? "No manual uploaded" : (
                          <ul className="flex flex-col gap-1">
                            {e.manuals.map((m) => (
                              <li key={m.id}>
                                <a href={`/equipment/manual/${m.id}`} target="_blank" rel="noopener" className="text-brand-text underline">
                                  {m.name}<span className="sr-only"> (PDF, opens in a new tab), manual for {e.name}</span>
                                </a>
                                <span className="text-ink-muted"> ({Math.max(1, Math.round(m.size / 1024))} KB)</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </dd>
                      <dt className="text-ink-muted">Notes</dt>
                      <dd className="whitespace-pre-line">{e.notes || "None"}</dd>
                      <dt className="text-ink-muted">Last check</dt>
                      <dd>{e.last_checked ? fmtDate(e.last_checked) : "No checks recorded yet"}</dd>
                    </dl>

                    {e.images.length > 0 && (
                      <ul className="mt-3 flex flex-wrap gap-3" aria-label={`Pictures of ${e.name}`}>
                        {e.images.map((im, n) => (
                          <li key={im.id}>
                            <a href={`/equipment/photo/${im.id}`} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded border border-line bg-white">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={`/equipment/photo/${im.id}?size=thumb`} alt={`Picture ${n + 1} of ${e.images.length}: ${e.name}`} loading="lazy" decoding="async" className="h-28 w-36 object-cover" />
                              <span className="sr-only">Open full size (opens in a new tab)</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}

                    {isAdmin && (
                      <div className="mt-3 flex flex-col gap-3">
                        {editId === e.id && (
                        <PanelDialog title={`Edit ${e.name}`} closeHref={`/equipment?tab=assets&open=${e.id}${q ? `&q=${encodeURIComponent(q)}` : ""}#item-${e.id}`}>
                          <form action={updateEquipment.bind(null, e.id)} className="flex flex-col gap-3">
                            <p className="text-sm text-ink-muted">Tick the parts you want to change. You can tick as many as you need, then save once. Anything left unticked stays as it is.</p>
                            <EditSection id={`${e.id}-${nonce}-s-details`} title="Name, brand and model / serial number">
                              <label className="flex flex-col gap-1 text-sm font-medium">Equipment name
                                <input name="name" required maxLength={120} defaultValue={e.name} className={field} />
                              </label>
                              <label className="flex flex-col gap-1 text-sm font-medium">Brand
                                <input name="brand" maxLength={100} defaultValue={e.brand} className={field} />
                              </label>
                              <label className="flex flex-col gap-1 text-sm font-medium">Model / serial number
                                <input name="model_serial" maxLength={200} defaultValue={e.model_serial} className={field} />
                              </label>
                            </EditSection>
                            <EditSection id={`${e.id}-${nonce}-s-spare`} title="Spare parts">
                              <label className="flex flex-col gap-1 text-sm font-medium">Spare parts
                                <textarea name="spare_parts" rows={3} maxLength={2000} defaultValue={e.spare_parts} className={field} />
                              </label>
                            </EditSection>
                            <EditSection id={`${e.id}-${nonce}-s-notes`} title="Notes">
                              <label className="flex flex-col gap-1 text-sm font-medium">Notes
                                <textarea name="notes" rows={3} maxLength={2000} defaultValue={e.notes} className={field} />
                              </label>
                            </EditSection>
                            <EditSection id={`${e.id}-${nonce}-s-manuals`} title={`Manuals (${e.manuals.length} of ${MAX_EQUIPMENT_MANUALS} used)`}>
                              <label className="flex flex-col gap-1 text-sm font-medium">Add manuals (PDF)
                                <input type="file" name="manual" accept="application/pdf,.pdf" multiple className={field} />
                              </label>
                              {e.manuals.length > 0 && (
                                <fieldset className="flex flex-col">
                                  <legend className="text-sm font-medium">Tick any manual to remove it when you save</legend>
                                  {e.manuals.map((m) => (
                                    <label key={m.id} className="flex min-h-11 items-center gap-2 text-sm">
                                      <input type="checkbox" name="remove_manual" value={m.id} className="h-5 w-5 accent-brand-text" /> Remove {m.name}
                                    </label>
                                  ))}
                                </fieldset>
                              )}
                            </EditSection>
                            <EditSection id={`${e.id}-${nonce}-s-pictures`} title={`Pictures (${e.images.length} of ${MAX_EQUIPMENT_IMAGES} used)`}>
                              <label className="flex flex-col gap-1 text-sm font-medium">Add pictures (JPEG, PNG or WebP)
                                <input type="file" name="images" accept="image/jpeg,image/png,image/webp" multiple className={field} />
                              </label>
                              {e.images.length > 0 && (
                                <fieldset className="flex flex-col gap-2">
                                  <legend className="text-sm font-medium">Tick any picture to remove it when you save</legend>
                                  <ul className="flex flex-wrap gap-3">
                                    {e.images.map((im, n) => (
                                      <li key={im.id} className="flex flex-col gap-1">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={`/equipment/photo/${im.id}?size=thumb`} alt="" loading="lazy" decoding="async" className="h-20 w-28 rounded border border-line object-cover" />
                                        <label className="flex min-h-11 items-center gap-2 text-sm">
                                          <input type="checkbox" name="remove_image" value={im.id} className="h-5 w-5 accent-brand-text" /> Remove picture {n + 1}
                                        </label>
                                      </li>
                                    ))}
                                  </ul>
                                </fieldset>
                              )}
                            </EditSection>
                            <button className={primary}>Save changes</button>
                          </form>
                        </PanelDialog>
                        )}
                        <form action={setEquipmentActive.bind(null, e.id, !e.active)}>
                          <button className={small}>{e.active ? "Archive" : "Restore"}<span className="sr-only"> {e.name}</span></button>
                        </form>
                      </div>
                    )}
                    </div>
                    </details>
                    {isAdmin && (
                      <Link
                        href={`/equipment?tab=assets&open=${e.id}&edit=${e.id}${q ? `&q=${encodeURIComponent(q)}` : ""}#item-${e.id}`}
                        className="absolute right-2 top-1.5 flex h-11 w-11 items-center justify-center rounded-md border border-transparent text-ink-muted hover:border-line hover:bg-white hover:text-ink hover:shadow-sm"
                        title="Edit"
                      >
                        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                        <span className="sr-only">Edit {e.name}</span>
                      </Link>
                    )}
                  </li>
  );

  return (
    <>
      {q && total > 0 && (
        <p role="status" className="text-sm text-ink-muted">
          {rows.length === 0 ? `No equipment matches "${q}".` : `Showing ${rows.length} of ${total} ${total === 1 ? "item" : "items"} matching "${q}".`}
        </p>
      )}

      {rows.length === 0 ? (
        total > 0 ? null : <p className="text-ink-muted">No equipment yet. Use Log new equipment on the dashboard to add the first item.</p>
      ) : (
        (Object.keys(CATEGORIES) as CategoryKey[]).map((cat, _i, all) => {
          const group = rows.filter((r) => r.category === cat);
          if (group.length === 0) return null;
          // Only show the group headings when equipment falls into more than one group.
          const grouped = all.filter((c) => rows.some((r) => r.category === c)).length > 1;
          return (
            <section key={cat} aria-labelledby={`cat-${cat}`} className="flex flex-col gap-3">
              <h2 id={`cat-${cat}`} className={grouped ? "text-xl font-semibold" : "sr-only"}>{CATEGORIES[cat].label}</h2>
              <ul className="flex flex-col gap-3">{group.map(renderItem)}</ul>
            </section>
          );
        })
      )}
      {isAdmin && <p className="text-sm text-ink-muted">Archiving equipment hides it from the check form and monthly reminders. Its past checks are kept, and you can restore it at any time.</p>}
    </>
  );
}
