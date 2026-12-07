"use client";
import { useEffect, useRef, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { submitEquipmentCheck, type CheckState } from "./actions";
import { CATEGORIES, ITEMS, MAX_CHECK_PHOTOS, isOptionalItem, type ChecklistKey } from "@/lib/equipment-shared";

export type EquipmentOption = { id: string; label: string };

const field = "rounded border border-line bg-white px-3 py-2 font-normal";

/**
 * Drop-down of equipment where any number of items can be ticked. The list is a native <details>, so it works
 * from the keyboard. A hidden required field makes the browser ask for at least one when nothing is ticked.
 */
function EquipmentPicker({ equipment, selected, setSelected }: { equipment: EquipmentOption[]; selected: string[]; setSelected: (ids: string[]) => void }) {
  const names = equipment.filter((e) => selected.includes(e.id)).map((e) => e.label);
  const summary = names.length === 0 ? "Choose equipment" : names.length <= 2 ? names.join(", ") : `${names.length} pieces of equipment selected`;
  const toggle = (id: string) => setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  // Close the list when the person clicks or tabs away from it, like an ordinary drop-down.
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (ev: Event) => { if (ref.current?.open && ev.target instanceof Node && !ref.current.contains(ev.target)) ref.current.open = false; };
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("focusin", close); };
  }, []);
  return (
    <div className="flex flex-col gap-1">
      <span id="equipment-label" className="text-sm font-medium">Equipment (choose one or more)</span>
      <details ref={ref} className="group relative">
        <summary aria-labelledby="equipment-label" className={`${field} flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden`}>
          <span className={names.length === 0 ? "text-ink-muted" : ""}>{summary}</span>
          <span aria-hidden="true" className="transition-transform group-open:rotate-180">▾</span>
        </summary>
        <div className="absolute left-0 right-0 z-30 mt-1 max-h-72 overflow-y-auto rounded border border-line bg-white shadow-lg">
          <div className="flex gap-2 border-b border-line p-2">
            <button type="button" onClick={() => setSelected(equipment.map((e) => e.id))} className="btn-sm">Select all</button>
            <button type="button" onClick={() => setSelected([])} className="btn-sm">Clear</button>
            <button type="button" onClick={() => { if (ref.current) ref.current.open = false; }} className="btn-sm ml-auto">Done</button>
          </div>
          <ul>
            {equipment.map((e) => (
              <li key={e.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-brand-soft">
                  <input type="checkbox" name="equipment" value={e.id} checked={selected.includes(e.id)} onChange={() => toggle(e.id)} className="h-5 w-5 shrink-0 accent-brand-text" />
                  <span>{e.label}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      </details>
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

      {state.error && <p role="alert" className="rounded border border-danger bg-white p-3 text-sm text-danger">{state.error}</p>}
      <Submit />
    </form>
  );
}
