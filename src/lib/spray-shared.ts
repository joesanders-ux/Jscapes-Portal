// Shared by the server and the browser form.
export const WIND = {
  calm: { label: "Calm", detail: "smoke rises straight up" },
  light: { label: "Light", detail: "you can feel it on your face, leaves rustle" },
  moderate: { label: "Moderate", detail: "small branches move, dust lifts" },
  strong: { label: "Strong", detail: "too windy to spray safely" },
} as const;
export type WindKey = keyof typeof WIND;
export const isWind = (v: unknown): v is WindKey => typeof v === "string" && v in WIND;

export const UNITS = ["ml", "L", "g", "kg"] as const;
export type Unit = (typeof UNITS)[number];
export const isUnit = (v: unknown): v is Unit => (UNITS as readonly string[]).includes(v as string);

export const EQUIPMENT = ["Knapsack sprayer", "Hand-held sprayer or lance", "Pedestrian sprayer", "Vehicle-mounted sprayer", "Other"] as const;

export const fmtNum = (n: number) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(n);

/** Parses a typed positive number ("12", "2.5"); null if it is not sensible. */
export function parseNum(raw: FormDataEntryValue | null, max: number): number | null {
  const s = String(raw ?? "").trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && n <= max ? n : null;
}
