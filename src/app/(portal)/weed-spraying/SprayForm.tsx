"use client";
import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { addSprayLog, type SprayState } from "./actions";
import { EQUIPMENT, UNITS, WIND, type Unit, type WindKey } from "@/lib/spray-shared";

export type Prefill = { site?: string; area?: string; amount?: string; unit?: Unit; water?: string; dose?: string };

const field = "h-11 rounded border border-line bg-white px-3 font-normal";
const area = "rounded border border-line bg-white px-3 py-2 font-normal";
const pill =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded border border-line bg-white px-4 py-2 has-[:checked]:border-brand-text has-[:checked]:bg-brand-soft has-[:checked]:font-semibold";

function Submit() {
  const { pending } = useFormStatus();
  return <button disabled={pending} className="btn-primary self-start">{pending ? "Saving..." : "Save spraying record"}</button>;
}

function YesNo({ name, legend, hint }: { name: string; legend: string; hint?: string }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {hint && <p className="mb-1 text-xs text-ink-muted">{hint}</p>}
      <div className="flex gap-3">
        {(["yes", "no"] as const).map((v) => (
          <label key={v} className={pill}>
            <input type="radio" name={name} value={v} required className="h-5 w-5 accent-brand-text" />{v === "yes" ? "Yes" : "No"}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The PA6 weed spraying record. The server checks every rule again, so this is convenience, not security. */
export function SprayForm({ today, operator, prefill }: { today: string; operator: string; prefill?: Prefill }) {
  const [state, action] = useFormState<SprayState, FormData>(addSprayLog, {});
  const [wind, setWind] = useState<WindKey | "">("");
  const [unit, setUnit] = useState<string>(prefill?.unit ?? "ml");
  return (
    <form action={action} className="flex flex-col gap-4">
      <p className="text-sm">Operator: <span className="font-semibold">{operator}</span> (you)</p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-medium">Date
          <input type="date" name="sprayed_on" required max={today} defaultValue={today} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Start time
          <input type="time" name="start_time" required className={field} />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-sm font-medium">Site or location
        <input name="site" required maxLength={150} defaultValue={prefill?.site} placeholder="Address or site name" className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">Weeds treated or reason for spraying
        <input name="target" required maxLength={150} placeholder="For example weeds in block paving" className={field} />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-medium">Product used
          <input name="product" required maxLength={100} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">MAPP number (optional)
          <input name="mapp_number" maxLength={30} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Dose rate
          <input name="dose_rate" required maxLength={100} defaultValue={prefill?.dose} placeholder="For example 6 ml per litre" className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Area treated (square metres)
          <input name="area_m2" required inputMode="decimal" defaultValue={prefill?.area} className={field} />
        </label>
        <div className="flex gap-2">
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-medium">Product used (amount)
            <input name="amount_used" required inputMode="decimal" defaultValue={prefill?.amount} className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">Unit
            <select name="amount_unit" value={unit} onChange={(e) => setUnit(e.target.value)} className={field}>
              {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
        </div>
        <label className="flex flex-col gap-1 text-sm font-medium">Water used in litres (optional)
          <input name="water_litres" inputMode="decimal" defaultValue={prefill?.water} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Equipment
          <select name="equipment" required defaultValue="" className={field}>
            <option value="" disabled>Choose equipment</option>
            {EQUIPMENT.map((e) => <option key={e} value={e}>{e}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Your PA6 certificate number (optional)
          <input name="certificate_no" maxLength={40} className={field} />
        </label>
      </div>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">Wind</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(WIND) as WindKey[]).map((k) => (
            <label key={k} className={pill}>
              <input type="radio" name="wind" value={k} required checked={wind === k} onChange={() => setWind(k)} className="h-5 w-5 accent-brand-text" />
              <span>{WIND[k].label}<span className="block text-xs font-normal text-ink-muted">{WIND[k].detail}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1 text-sm font-medium">Temperature in degrees C (optional)
        <input name="temperature_c" inputMode="numeric" className={`${field} w-32`} />
      </label>

      <YesNo name="dry_conditions" legend="Dry, with no rain expected during the product's rainfast period?" />
      <YesNo name="near_water" legend="Sprayed near a watercourse, ditch or drain?" hint="Say what precautions were taken in Notes." />
      <YesNo name="ppe_worn" legend="Correct PPE worn?" />
      <YesNo name="signs_displayed" legend="Warning signs put up where they were needed?" />

      <label className="flex flex-col gap-1 text-sm font-medium">Notes (required if wind was strong, it was not dry, it was near water, or PPE was not worn)
        <textarea name="notes" rows={3} maxLength={1500} className={area} />
      </label>

      {state?.error && <p role="alert" className="rounded border border-danger bg-white p-3 text-sm text-danger">{state?.error}</p>}
      <Submit />
    </form>
  );
}
