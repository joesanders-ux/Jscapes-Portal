"use client";
import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { submitAccidentReport, type ReportState } from "./actions";
import { PERSON_TYPES } from "@/lib/accidents-shared";

const field = "rounded border border-line bg-white px-3 py-2 font-normal";

function Submit() {
  const { pending } = useFormStatus();
  return <button disabled={pending} className="self-start btn-primary disabled:opacity-60">{pending ? "Sending..." : "Submit report"}</button>;
}

/** The accident report form. Stays open with what was typed if something is missing. `now` is London time, for the date box. */
export function AccidentForm({ now }: { now: string }) {
  const [state, action] = useFormState<ReportState, FormData>(submitAccidentReport, {});
  const [injured, setInjured] = useState<"yes" | "no" | "">("");
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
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
        <select name="person_type" defaultValue="staff" className={`${field} h-10 py-0`}>
          {Object.entries(PERSON_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">What happened
        <textarea name="description" required rows={4} maxLength={3000} className={field} />
      </label>

      <fieldset className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm sm:col-span-2">
        <legend className="mb-1 font-medium">Was anyone injured?</legend>
        <label className="flex items-center gap-2"><input type="radio" name="injured" value="yes" required checked={injured === "yes"} onChange={() => setInjured("yes")} /> Yes</label>
        <label className="flex items-center gap-2"><input type="radio" name="injured" value="no" checked={injured === "no"} onChange={() => setInjured("no")} /> No (near miss, damage only)</label>
      </fieldset>

      {injured === "yes" && (
        <>
          <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">What was the injury
            <textarea name="injury_details" required rows={2} maxLength={2000} className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">First aid or treatment given
            <textarea name="treatment" rows={2} maxLength={2000} className={field} />
          </label>
          <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2">
            <input type="checkbox" name="emergency_services" /> Ambulance or other emergency services were called
          </label>
        </>
      )}

      <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">Witnesses (names, if any)
        <input name="witnesses" maxLength={1000} autoComplete="off" className={field} />
      </label>

      {state.error && <p role="alert" className="rounded border border-danger bg-white p-3 text-sm text-danger sm:col-span-2">{state.error}</p>}
      <Submit />
    </form>
  );
}
