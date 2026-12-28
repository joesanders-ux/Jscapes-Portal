"use client";
import { useState } from "react";
import { typedNumber } from "@/lib/spray-calc";
import { fmtNum } from "@/lib/spray-shared";
import { AreaMap, type MeasuredArea } from "../weed-spraying/calculator/AreaMap";

const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const field = "h-11 rounded border border-line bg-white px-3 font-normal";

/** Lawn price = lawn area in square metres x price per square metre. The map is the same one the weed spraying calculator uses. */
export function LawnCalculator({ mapsKey }: { mapsKey: string }) {
  const [measured, setMeasured] = useState<MeasuredArea>({ area: null, address: "" });
  const [price, setPrice] = useState("");
  const { area, address } = measured;
  const priceN = typedNumber(price);
  // Worked out in pence so the total never shows a fraction of a penny.
  const total = area && priceN ? Math.round(area * priceN * 100) / 100 : null;

  return (
    <div className="flex flex-col gap-6">
      <AreaMap mapsKey={mapsKey} onChange={setMeasured} purpose="lawn" />

      <section aria-labelledby="price-h" className="flex flex-col gap-3 rounded-xl border border-line bg-surface-raised p-4">
        <h2 id="price-h" className="text-lg font-semibold">3. Price</h2>
        <label className="flex max-w-xs flex-col gap-1 text-sm font-medium">Price per square metre (£)
          <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="For example 0.85" className={field} />
        </label>
        {price.trim() !== "" && !priceN && <p role="alert" className="text-sm text-danger">Enter the price as a number above 0, for example 0.85.</p>}

        {total !== null && area && priceN ? (
          <div className="rounded-lg border border-brand bg-brand-soft p-4" aria-live="polite">
            <p className="text-2xl font-semibold">Price: {gbp.format(total)}</p>
            <p className="mt-1 text-sm">{fmtNum(area)} m² at {gbp.format(priceN)} per m²{address ? ` for ${address}` : ""}.</p>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">{area ? "Enter the price per square metre to see the total." : "Outline the lawn on the map, or type its area, then enter the price per square metre."}</p>
        )}
      </section>
    </div>
  );
}
