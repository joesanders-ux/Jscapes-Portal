"use client";
import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { STOCK_CATEGORIES } from "@/lib/stock-shared";
import { removeItem, requestOrder, saveItem, setQuantity, type StockState } from "./actions";

const field = "h-11 rounded border border-line bg-white px-3 font-normal";

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <button disabled={pending} className="btn-primary">{pending ? "Saving..." : label}</button>;
}
const ErrorLine = ({ error }: { error?: string }) =>
  error ? <p role="alert" className="rounded border border-danger bg-white p-3 text-sm text-danger">{error}</p> : null;

/** Add an item (no `item`) or change one's details. The quantity is set on adding; afterwards use Update quantity. */
export function ItemForm({ item, defaultCategory }: { item?: { id: string; name: string; category: string; unit: string; notes: string }; defaultCategory?: string }) {
  const [state, action] = useFormState<StockState, FormData>(saveItem.bind(null, item?.id), {});
  return (
    <div className="flex flex-col gap-3">
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium">Item name
        <input name="name" required maxLength={100} defaultValue={item?.name} placeholder="For example 2-stroke fuel mix" className={field} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-medium">Category
          <select name="category" required defaultValue={item?.category ?? defaultCategory ?? ""} className={field}>
            <option value="" disabled>Choose a category</option>
            {STOCK_CATEGORIES.map((c) => <option key={c.key} value={c.label}>{c.label}</option>)}
            {/* An older category typed in before the four tabs existed stays selectable until it is changed. */}
            {item && item.category !== "" && !STOCK_CATEGORIES.some((c) => c.label === item.category) && <option value={item.category}>{item.category} (older category)</option>}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Counted in (optional)
          <input name="unit" maxLength={30} defaultValue={item?.unit} placeholder="litres, bags, boxes" className={field} />
        </label>
      </div>
      {!item && (
        <label className="flex flex-col gap-1 text-sm font-medium">In stock now
          <input name="quantity" required inputMode="decimal" defaultValue="0" className={field} />
        </label>
      )}
      <label className="flex flex-col gap-1 text-sm font-medium">Notes (optional)
        <textarea name="notes" rows={2} maxLength={300} defaultValue={item?.notes} className="rounded border border-line bg-white px-3 py-2 font-normal" />
      </label>
      <ErrorLine error={state?.error} />
      <div><Submit label={item ? "Save changes" : "Add item"} /></div>
    </form>
    {/* A separate form: forms cannot be nested. */}
    {item && (
      <form action={removeItem.bind(null, item.id)} className="border-t border-line pt-3">
        <p className="mb-2 text-sm text-ink-muted">Removing an item takes it off the list. Order requests already made for it are kept.</p>
        <button className="btn-outline">Remove item</button>
      </form>
    )}
    </div>
  );
}

export function QuantityForm({ id, name, quantity, unit }: { id: string; name: string; quantity: string; unit: string }) {
  const [state, action] = useFormState<StockState, FormData>(setQuantity.bind(null, id), {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium">{name}: how many{unit ? ` ${unit}` : ""} are in stock now?
        <input name="quantity" required inputMode="decimal" defaultValue={quantity} className={field} />
      </label>
      <ErrorLine error={state?.error} />
      <div><Submit label="Save" /></div>
    </form>
  );
}

/** Ask for an order of a listed item (found by searching the list), or of something not on the list. */
export function OrderForm({ items, defaultItem }: { items: { id: string; label: string; category: string }[]; defaultItem?: string }) {
  const [state, action] = useFormState<StockState, FormData>(requestOrder, {});
  const [choice, setChoice] = useState(defaultItem ?? (items.length ? "" : "other"));
  const [search, setSearch] = useState("");
  const needle = search.trim().toLowerCase();
  // An item chosen with its own Request button is listed first, so it is in view.
  const ordered = defaultItem ? [...items.filter((i) => i.id === defaultItem), ...items.filter((i) => i.id !== defaultItem)] : items;
  const shown = needle ? ordered.filter((i) => i.label.toLowerCase().includes(needle) || i.category.toLowerCase().includes(needle)) : ordered;
  const option = "flex min-h-11 cursor-pointer items-center gap-3 border-b border-line px-3 py-2 last:border-0 has-[:checked]:bg-brand-soft has-[:checked]:font-semibold";
  return (
    <form action={action} className="flex flex-col gap-3">
      {/* The chosen item is sent from here, so it is still sent if a later search hides it from the list. */}
      <input type="hidden" name="item" value={choice} />
      {items.length > 0 && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-sm font-medium">Search the stock list
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or category" autoComplete="off" className={field} />
          </label>
          <div role="radiogroup" aria-label="Item to order" className="max-h-60 overflow-y-auto rounded border border-line bg-white">
            {shown.length === 0 && <p className="px-3 py-3 text-sm text-ink-muted">No items match that search.</p>}
            {shown.map((i) => (
              <label key={i.id} className={option}>
                <input type="radio" name="item_choice" checked={choice === i.id} onChange={() => setChoice(i.id)} className="h-5 w-5 accent-brand-text" />
                <span>{i.label}{i.category && <span className="block text-xs font-normal text-ink-muted">{i.category}</span>}</span>
              </label>
            ))}
            <label className={option}>
              <input type="radio" name="item_choice" checked={choice === "other"} onChange={() => setChoice("other")} className="h-5 w-5 accent-brand-text" />
              <span>Something not on the list</span>
            </label>
          </div>
        </div>
      )}
      {choice === "other" && (
        <label className="flex flex-col gap-1 text-sm font-medium">What is needed
          <input name="item_name" required maxLength={100} className={field} />
        </label>
      )}
      <label className="flex flex-col gap-1 text-sm font-medium">How many
        <input name="quantity" required inputMode="decimal" defaultValue="1" className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">Note (optional)
        <textarea name="note" rows={2} maxLength={300} placeholder="Brand, size, how urgent" className="rounded border border-line bg-white px-3 py-2 font-normal" />
      </label>
      <ErrorLine error={state?.error} />
      <div><Submit label="Send request" /></div>
    </form>
  );
}
