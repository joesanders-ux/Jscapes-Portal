"use client";
import { useFormState, useFormStatus } from "react-dom";
import { addVan, saveVanDate, saveVanWarranty, updateVan, type CheckState } from "./actions";

const field = "rounded border border-line bg-white px-3 py-2 font-normal";

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <button disabled={pending} className="btn-primary">{pending ? "Saving..." : label}</button>;
}

function ErrorLine({ error }: { error?: string }) {
  return error ? <p role="alert" className="rounded border border-danger bg-white p-3 text-sm text-danger">{error}</p> : null;
}

/** Add a vehicle (no `vanId`) or change one. The server checks everything again. */
export function VanForm({ vanId, registration = "", description = "" }: { vanId?: string; registration?: string; description?: string }) {
  const [state, action] = useFormState<CheckState, FormData>(vanId ? updateVan.bind(null, vanId) : addVan, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium">Registration
        <input name="registration" required maxLength={12} autoCapitalize="characters" defaultValue={registration} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">Make and model
        <input name="description" maxLength={80} defaultValue={description} placeholder="For example Ford Transit Connect" className={field} />
      </label>
      <ErrorLine error={state?.error} />
      <div className="flex flex-wrap gap-2"><Submit label={vanId ? "Save changes" : "Add vehicle"} /></div>
    </form>
  );
}

/** Set or change one key date, choose whether reminders are sent, or clear the date. */
export function DateForm({ vanId, kind, label, due, reminders }: { vanId: string; kind: string; label: string; due: string | null; reminders: boolean }) {
  const [state, action] = useFormState<CheckState, FormData>(saveVanDate.bind(null, vanId, kind), {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium">Next {label} due date
        <input type="date" name="due_date" defaultValue={due ?? ""} min="2000-01-01" max="2100-12-31" className={field} />
      </label>
      <label className="flex min-h-11 items-start gap-2 text-sm font-medium">
        <input type="checkbox" name="reminders" defaultChecked={reminders} className="mt-0.5 h-5 w-5 accent-brand-text" />
        <span>Send reminders to the administrators 14 days before, 7 days before and on the day it is due
          <span className="block font-normal text-ink-muted">They appear in Notifications until the date is updated.</span></span>
      </label>
      <ErrorLine error={state?.error} />
      <div className="flex flex-wrap gap-2">
        <Submit label="Save date" />
        {due && <button name="intent" value="clear" formNoValidate className="btn-outline">Clear date</button>}
      </div>
    </form>
  );
}

/** The warranty details and end date for one vehicle. Clear removes the warranty. */
export function WarrantyForm({ vanId, provider, reference, start, details, end, reminders, exists }: {
  vanId: string; provider: string; reference: string; start: string | null; details: string; end: string | null; reminders: boolean; exists: boolean;
}) {
  const [state, action] = useFormState<CheckState, FormData>(saveVanWarranty.bind(null, vanId), {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium">Warranty provider
        <input name="provider" maxLength={120} defaultValue={provider} placeholder="For example the dealer or warranty company" className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">Policy or reference number
        <input name="reference" maxLength={80} defaultValue={reference} className={field} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-medium">Starts (optional)
          <input type="date" name="start_date" defaultValue={start ?? ""} min="2000-01-01" max="2100-12-31" className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Ends
          <input type="date" name="end_date" defaultValue={end ?? ""} min="2000-01-01" max="2100-12-31" className={field} />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">What it covers, mileage limit, claim contact (optional)
        <textarea name="details" rows={3} maxLength={2000} defaultValue={details} className={field} />
      </label>
      <label className="flex min-h-11 items-start gap-2 text-sm font-medium">
        <input type="checkbox" name="reminders" defaultChecked={reminders} className="mt-0.5 h-5 w-5 accent-brand-text" />
        <span>Send reminders to the administrators 14 days before, 7 days before and on the day the warranty ends</span>
      </label>
      <ErrorLine error={state?.error} />
      <div className="flex flex-wrap gap-2">
        <Submit label="Save warranty" />
        {exists && <button name="intent" value="clear" formNoValidate className="btn-outline">Clear warranty</button>}
      </div>
    </form>
  );
}
