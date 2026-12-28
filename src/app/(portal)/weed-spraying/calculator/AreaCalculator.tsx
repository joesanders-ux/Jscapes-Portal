"use client";
import { useState } from "react";
import Link from "next/link";
import { calcSpray, productAmount, typedNumber, type DoseMode } from "@/lib/spray-calc";
import { fmtNum } from "@/lib/spray-shared";
import { AreaMap, type MeasuredArea } from "./AreaMap";

const field = "h-11 rounded border border-line bg-white px-3 font-normal";

export function AreaCalculator({ mapsKey }: { mapsKey: string }) {
  const [measured, setMeasured] = useState<MeasuredArea>({ area: null, address: "" });
  const { area, address: found } = measured;
  const [volume, setVolume] = useState("");
  const [mode, setMode] = useState<DoseMode>("per_litre");
  const [dose, setDose] = useState("");
  const [tank, setTank] = useState("15");

  const volN = typedNumber(volume);
  const doseN = typedNumber(dose);
  const tankN = tank.trim() === "" ? null : typedNumber(tank);
  const result = area && volN && doseN ? calcSpray({ areaM2: area, volumeLPerHa: volN, mode, dose: doseN, tankL: tankN }) : null;
  const product = result ? productAmount(result.productMl) : null;

  let logHref: string | null = null;
  if (area) {
    const q = new URLSearchParams({ log: "1", area: String(area) });
    if (found) q.set("site", found.slice(0, 150));
    if (result && product && doseN) {
      q.set("amount", String(product.amount));
      q.set("unit", product.unit);
      q.set("water", String(Math.round(result.waterL * 100) / 100));
      q.set("dose", mode === "per_litre" ? `${fmtNum(doseN)} ml per litre of water` : `${fmtNum(doseN)} L per hectare`);
    }
    logHref = `/weed-spraying?${q.toString()}`;
  }


  return (
    <div className="flex flex-col gap-6">
      <AreaMap mapsKey={mapsKey} onChange={setMeasured} purpose="spray" />

      <section aria-labelledby="calc-h" className="flex flex-col gap-3 rounded-xl border border-line bg-surface-raised p-4">
        <h2 id="calc-h" className="text-lg font-semibold">3. How much product and water</h2>
        <p className="text-sm text-ink-muted">Take the spray volume and dose rate from the product label or your method statement. Nothing is filled in for you.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm font-medium">Spray volume (litres of spray per hectare)
            <input value={volume} onChange={(e) => setVolume(e.target.value)} inputMode="decimal" className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">Dose rate is given as
            <select value={mode} onChange={(e) => setMode(e.target.value as DoseMode)} className={field}>
              <option value="per_litre">ml of product per litre of water</option>
              <option value="per_ha">litres of product per hectare</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">Dose rate ({mode === "per_litre" ? "ml per litre" : "litres per hectare"})
            <input value={dose} onChange={(e) => setDose(e.target.value)} inputMode="decimal" className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">Sprayer tank size in litres (optional)
            <input value={tank} onChange={(e) => setTank(e.target.value)} inputMode="decimal" className={field} />
          </label>
        </div>
        {(volume.trim() !== "" && !volN) || (dose.trim() !== "" && !doseN) ? (
          <p role="alert" className="text-sm text-danger">Spray volume and dose rate must be numbers above 0.</p>
        ) : null}

        {result && product && (
          <div className="rounded-lg border border-brand bg-brand-soft p-4" aria-live="polite">
            <p className="text-lg font-semibold">Product needed: {fmtNum(product.amount)} {product.unit}</p>
            <p className="text-lg font-semibold">Water needed: {fmtNum(result.waterL)} litres</p>
            {result.tanks !== null && tankN && result.productPerTankMl !== null && (
              <p className="mt-1 text-sm">
                That is {fmtNum(Math.round(result.tanks * 10) / 10)} tanks of {fmtNum(tankN)} litres. For a full tank, mix{" "}
                {(() => { const t = productAmount(result.productPerTankMl); return `${fmtNum(t.amount)} ${t.unit}`; })()} of product with water to make {fmtNum(tankN)} litres.
              </p>
            )}
          </div>
        )}
        {!result && area && <p className="text-sm text-ink-muted">Enter the spray volume and dose rate to see the amounts.</p>}

        {logHref && (
          <Link href={logHref} className="btn-primary self-start">Start a logbook record with these figures</Link>
        )}
      </section>
    </div>
  );
}
