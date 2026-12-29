"use client";
import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { submitEquipmentCheck, type CheckState } from "./actions";
import { CATEGORIES, ITEMS, MAX_CHECK_PHOTOS, isOptionalItem, type ChecklistKey } from "@/lib/equipment-shared";

export type EquipmentOption = { id: string; label: string };

const field = "rounded border border-line bg-white px-3 py-2 font-normal";

/**
 * Drop-down of equipment where any number of items can be ticked. It is a button that opens a list (plain state, no
 * <details>), so it behaves the same in every browser. The list closes with Done, Escape, or by moving away from it.
 * A hidden required field makes the browser ask for at least one when nothing is ticked.
 */
function EquipmentPicker({ equipment, selected, setSelected }: { equipment: EquipmentOption[]; selected: string[]; setSelected: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const shown = equipment.filter((e) => e.label.toLowerCase().includes(q.trim().toLowerCase()));
  const names = equipment.filter((e) => selected.includes(e.id)).map((e) => e.label);
  const summary = names.length === 0 ? "Choose equipment" : names.length <= 2 ? names.join(", ") : `${names.length} pieces of equipment selected`;
  const toggle = (id: string) => setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <div
      className="relative flex flex-col gap-1"
      onBlur={(ev) => { if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) setOpen(false); }}
      onKeyDown={(ev) => { if (ev.key === "Escape") setOpen(false); }}
    >
      <span id="equipment-label" className="text-sm font-medium">Equipment (search and choose one or more)</span>
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-labelledby="equipment-label equipment-summary"
        onClick={() => { setQ(""); setOpen((o) => !o); }}
        className={`${field} flex min-h-11 w-full items-center justify-between gap-2 text-left`}
      >
        <span id="equipment-summary" className={names.length === 0 ? "text-ink-muted" : ""}>{summary}</span>
        <span aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded border border-line bg-white shadow-lg">
          <div className="border-b border-line p-2">
            <label className="sr-only" htmlFor="equipment-search">Search equipment</label>
            <input
              id="equipment-search"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
              placeholder="Search by name, brand or model"
              autoComplete="off"
              autoFocus
              className={`${field} w-full`}
            />
          </div>
          <div className="flex gap-2 border-b border-line p-2">
            <button type="button" onClick={() => setSelected(Array.from(new Set([...selected, ...shown.map((e) => e.id)])))} className="btn-sm">{q.trim() ? "Select shown" : "Select all"}</button>
            <button type="button" onClick={() => setSelected([])} className="btn-sm">Clear</button>
            <button type="button" onClick={() => setOpen(false)} className="btn-sm ml-auto">Done</button>
          </div>
          {shown.length === 0 && <p className="px-3 py-3 text-sm text-ink-muted" role="status">No equipment matches &ldquo;{q}&rdquo;.</p>}
          <ul>
            {shown.map((e) => (
              <li key={e.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-brand-soft">
                  <input type="checkbox" value={e.id} checked={selected.includes(e.id)} onChange={() => toggle(e.id)} className="h-5 w-5 shrink-0 accent-brand-text" />
                  <span>{e.label}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
      {/* The ticked items are always sent as hidden fields, so a search that hides some of them never drops them. */}
      {selected.map((id) => <input key={id} type="hidden" name="equipment" value={id} />)}
      {/* Not shown: only there so the browser asks for a choice when nothing is ticked. */}
      <input tabIndex={-1} aria-hidden="true" required value={selected.length > 0 ? "chosen" : ""} onChange={() => {}} className="pointer-events-none -mt-1 h-0 w-0 opacity-0" />
    </div>
  );
}

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="self-start btn-primary px-5 py-2.5 disabled:opacity-60">
      {pending ? "Submitting..." : "Submit equipment check"}
    </button>
  );
}

/**
 * One checklist (Hand tools, Lawn mowers or Petrol equipment): choose the equipment, tick what was done,
 * add notes. The server works out the checklist again and checks every rule, so this is convenience,
 * not security.
 */
export function CheckForm({ checklist, equipment, defaultEquipment }: { checklist: ChecklistKey; equipment: EquipmentOption[]; defaultEquipment?: string }) {
  const [state, action] = useFormState<CheckState, FormData>(submitEquipmentCheck, {});
  const items = CATEGORIES[checklist].items;
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<string[]>(defaultEquipment && equipment.some((e) => e.id === defaultEquipment) ? [defaultEquipment] : []);
  // Anything that is not ticked (other than "if required" items) needs a reason in Notes.
  const needsNotes = items.some((key) => !ticked[key] && !isOptionalItem(key));

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="checklist" value={checklist} />

      <EquipmentPicker equipment={equipment} selected={selected} setSelected={setSelected} />

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Tick each check you have done</legend>
        {items.map((key) => (
          <label key={key} className="flex min-h-11 cursor-pointer items-center gap-3 rounded border border-line bg-white px-4 py-2 has-[:checked]:border-brand-text has-[:checked]:bg-brand-soft">
            <input
              type="checkbox"
              name={key}
              checked={ticked[key] === true}
              onChange={(e) => setTicked((t) => ({ ...t, [key]: e.target.checked }))}
              className="h-6 w-6 shrink-0 accent-brand-text"
            />
            <span>{ITEMS[key].label}</span>
          </label>
        ))}
      </fieldset>

      <label className="flex flex-col gap-1 text-sm font-medium">
        Notes
        <textarea name="notes" rows={3} maxLength={2000} required={needsNotes} className={field} />
      </label>

      <label className="flex flex-col gap-1 text-sm font-medium">Add photos if applicable
        <span className="text-xs font-normal text-ink-muted">Up to {MAX_CHECK_PHOTOS} photos, JPEG, PNG or WebP. They are added to the check for every piece of equipment you chose.</span>
        <input type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple className={field} />
      </label>

      {state?.error && <p role="alert" className="rounded border border-danger bg-white p-3 text-sm text-danger">{state?.error}</p>}
      <Submit />
    </form>
  );
}
