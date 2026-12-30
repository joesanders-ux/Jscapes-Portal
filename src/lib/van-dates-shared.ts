// Shared by the server and the browser. No server-only code here.

export const DATE_KINDS = [
  { key: "road_tax", label: "Road tax" },
  { key: "mot", label: "MOT" },
  { key: "service", label: "Service" },
  { key: "insurance", label: "Insurance" },
  { key: "warranty", label: "Warranty expiry" },
] as const;
export type DateKind = (typeof DATE_KINDS)[number]["key"];
export const isDateKind = (v: unknown): v is DateKind => DATE_KINDS.some((k) => k.key === v);

/** The dates shown as cards under "Key dates". The warranty end date has its own Warranty section. */
export const KEY_DATE_KINDS = DATE_KINDS.filter((k) => k.key !== "warranty");

/** Reminders go out this many days before a date is due. */
export const REMINDER_DAYS = [30, 14] as const;

/** Today's date in the UK as "YYYY-MM-DD". */
export function ukToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Whole days from `from` to `to` (both "YYYY-MM-DD"); negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

/** A real calendar date in "YYYY-MM-DD" form, with a sensible year. */
export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return false;
  const y = Number(s.slice(0, 4));
  return y >= 2000 && y <= 2100;
}

export type DateStatusKey = "none" | "overdue" | "soon" | "ok";

// Every status has a symbol and words, so colour is never the only cue.
export const DATE_STATUS = {
  none: { symbol: "–", classes: "text-ink-muted" },
  overdue: { symbol: "▲", classes: "text-danger" },
  soon: { symbol: "◆", classes: "text-warn" },
  ok: { symbol: "✓", classes: "text-brand-text" },
} as const;

export function dateStatus(due: string | null, today: string): { key: DateStatusKey; text: string; days: number | null } {
  if (!due) return { key: "none", text: "No date set", days: null };
  const days = daysBetween(today, due);
  if (days < 0) return { key: "overdue", text: `Overdue by ${-days} ${days === -1 ? "day" : "days"}`, days };
  if (days === 0) return { key: "soon", text: "Due today", days };
  if (days <= 30) return { key: "soon", text: `Due in ${days} ${days === 1 ? "day" : "days"}`, days };
  return { key: "ok", text: `Due in ${days} days`, days };
}

export const fmtDueDate = (s: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${s}T00:00:00Z`));
