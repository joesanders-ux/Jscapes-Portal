"use client";
import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { submitAccidentReport, type ReportState } from "./actions";
import { OUTCOMES, PERSON_TYPES, type Outcome } from "@/lib/accidents-shared";

const field = "rounded border border-line bg-white px-3 py-2 font-normal";

function Submit() {
  const { pending } = useFormStatus();
  return <button disabled={pending} className="self-start btn-primary disabled:opacity-60">{pending ? "Sending..." : "Submit report"}</button>;
}

function YesNo({ name, legend, value, onChange }: { name: string; legend: string; value?: "yes" | "no" | ""; onChange?: (v: "yes" | "no") => void }) {
  return (
    <fieldset className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm sm:col-span-2">
      <legend className="mb-1 font-medium">{legend}</legend>
      {(["yes", "no"] as const).map((v) => (
        <label key={v} className="flex items-center gap-2">
          <input
            type="radio" name={name} value={v} required
            {...(onChange ? { checked: value === v, onChange: () => onChange(v) } : {})}
          />
          {v === "yes" ? "Yes" : "No"}
        </label>
      ))}
    </fieldset>
  );
}

/**
 * The accident report form. Every question is required. It stays open with what was typed if something is missing.
 * `now` is London time, for the date box.
 */
export function AccidentForm({ now }: { now: string }) {
  const [state, action] = useFormState<ReportState, FormData>(submitAccidentReport, {});
  const [damaged, setDamaged] = useState<"yes" | "no" | "">("");
  const [outcome, setOutcome] = useState<Outcome | "">("");
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">Who are you reporting for?
        <select name="reported_for" required defaultValue="" className={`${field} h-10 py-0`}>
          <option value="" disabled>Choose one</option>
          <option value="self">On behalf of myself</option>
          <option value="other">On behalf of someone else</option>
        </select>
      </label>
      <YesNo name="public_involved" legend="Was a customer or member of the public involved?" />

      <label className="flex flex-col gap-1 text-sm font-medium">Date and time it happened
        <input type="datetime-local" name="occurred_at" required defaultValue={now} max={now} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">Where it happened
        <input name="location" required maxLength={200} placeholder="For example the customer's garden, or the depot" autoComplete="off" className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">Name of the person involved
        <input name="person_name" required maxLength={120} autoComplete="off" className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">They are
        <select name="person_type" required defaultValue="staff" className={`${field} h-10 py-0`}>
          {Object.entries(PERSON_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">What happened
        <textarea name="description" required rows={4} maxLength={3000} className={field} />
      </label>

      <YesNo name="property_damaged" legend="Was any property or items damaged?" value={damaged} onChange={setDamaged} />
      {damaged === "yes" && (
        <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">Please explain what was damaged
          <textarea name="damage_details" required rows={3} maxLength={2000} className={field} />
        </label>
      )}

      <fieldset className="flex flex-col gap-1 text-sm sm:col-span-2">
        <legend className="mb-1 font-medium">Was anyone injured?</legend>
        {(Object.entries(OUTCOMES) as [Outcome, string][]).map(([k, label]) => (
          <label key={k} className="flex items-center gap-2">
            <input type="radio" name="outcome" value={k} required checked={outcome === k} onChange={() => setOutcome(k)} /> {label}
          </label>
        ))}
      </fieldset>

      {outcome === "injury" && (
        <>
          <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">What was the injury
            <textarea name="injury_details" required rows={2} maxLength={2000} className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">First aid or treatment given (write None if none)
            <textarea name="treatment" required rows={2} maxLength={2000} className={field} />
          </label>
          <YesNo name="emergency_services" legend="Were an ambulance or other emergency services called?" />
        </>
      )}

      <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">Witnesses (names, or write None)
        <input name="witnesses" required maxLength={1000} autoComplete="off" className={field} />
      </label>

      {state?.error && <p role="alert" className="rounded border border-danger bg-white p-3 text-sm text-danger sm:col-span-2">{state?.error}</p>}
      <Submit />
    </form>
  );
}
