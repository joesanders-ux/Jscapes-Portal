// The area spraying calculator's sums. Plain functions, used by the browser (live results) and nothing else.
export type DoseMode = "per_litre" | "per_ha";

export type SprayInput = {
  areaM2: number;
  /** Spray volume: litres of mixed spray applied per hectare. Comes from the product label or the method statement. */
  volumeLPerHa: number;
  mode: DoseMode;
  /** ml of product per litre of water (per_litre) or litres of product per hectare (per_ha). */
  dose: number;
  /** Size of the sprayer tank in litres, if known. */
  tankL: number | null;
};

export type SprayResult = {
  hectares: number;
  waterL: number;
  productMl: number;
  tanks: number | null;
  productPerTankMl: number | null;
};

export function calcSpray(i: SprayInput): SprayResult {
  const hectares = i.areaM2 / 10_000;
  const waterL = hectares * i.volumeLPerHa;
  const productMl = i.mode === "per_litre" ? waterL * i.dose : hectares * i.dose * 1000;
  const tanks = i.tankL && i.tankL > 0 ? waterL / i.tankL : null;
  const productPerTankMl = i.tankL && i.tankL > 0 && waterL > 0 ? (productMl * i.tankL) / waterL : null;
  return { hectares, waterL, productMl, tanks, productPerTankMl };
}

/** Shows millilitres as litres once they reach 1000. */
export function productAmount(ml: number): { amount: number; unit: "ml" | "L" } {
  return ml >= 1000 ? { amount: Math.round((ml / 1000) * 100) / 100, unit: "L" } : { amount: Math.round(ml * 100) / 100, unit: "ml" };
}

/** A typed positive number such as "12" or "2.5"; null if it is empty or not sensible. */
export function typedNumber(s: string): number | null {
  const t = s.trim();
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  const n = Number(t);
  return n > 0 && Number.isFinite(n) ? n : null;
}
