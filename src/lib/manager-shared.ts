import { addDays, addMonths, fmtMonth, startOfMonth, toDate } from "./dates";

/** The figures on the manager dashboard. Where each one comes from (hand entry, GoHighLevel or ServiceM8) is decided in `metricSource` (src/lib/manager.ts). */
export const METRICS = {
  reviews: { label: "Reviews received" },
  calls: { label: "Calls received" },
  enquiries: { label: "Enquiries received" },
  emails: { label: "Emails received" },
  appointments: { label: "Appointments booked" },
  visits: { label: "Visits completed" },
} as const;
export type Metric = keyof typeof METRICS;
export const METRIC_KEYS = Object.keys(METRICS) as Metric[];
export const isMetric = (v: unknown): v is Metric => typeof v === "string" && Object.prototype.hasOwnProperty.call(METRICS, v);

export const MAX_COUNT = 100000;

export const RANGES = {
  month: "This month",
  "last-month": "Last month",
  "30": "Last 30 days",
  year: "This year",
} as const;
export type Range = keyof typeof RANGES;
export const isRange = (v: unknown): v is Range => typeof v === "string" && Object.prototype.hasOwnProperty.call(RANGES, v);

export type Period = { from: string; to: string; prevFrom: string; prevTo: string; title: string; prevTitle: string };

const daysBetween = (from: string, to: string) => Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000) + 1;
const fmtDate = (ymd: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(toDate(ymd));

/** The period to show, and the one just before it to compare with (the month before, the 30 days before, or last year). */
export function periodFor(range: Range, today: string): Period {
  if (range === "30") {
    const from = addDays(today, -29);
    const prevTo = addDays(from, -1);
    const prevFrom = addDays(prevTo, -29);
    return { from, to: today, prevFrom, prevTo, title: `${fmtDate(from)} to ${fmtDate(today)}`, prevTitle: "the 30 days before" };
  }
  if (range === "year") {
    const from = `${today.slice(0, 4)}-01-01`;
    const to = `${today.slice(0, 4)}-12-31`;
    return { from, to, prevFrom: addMonths(from, -12), prevTo: addDays(from, -1), title: today.slice(0, 4), prevTitle: `${Number(today.slice(0, 4)) - 1}` };
  }
  const first = range === "month" ? startOfMonth(today) : addMonths(startOfMonth(today), -1);
  const prevFirst = addMonths(first, -1);
  return { from: first, to: addDays(addMonths(first, 1), -1), prevFrom: prevFirst, prevTo: addDays(first, -1), title: fmtMonth(first), prevTitle: fmtMonth(prevFirst) };
}

export const periodLength = daysBetween;

/** "Up 12%", "Down 5%", "No change", or "Nothing recorded before" when there is nothing to compare with. */
export function changeText(now: number, before: number, prevTitle: string): { arrow: string; text: string } {
  if (before === 0 && now === 0) return { arrow: "–", text: `No change on ${prevTitle}` };
  if (before === 0) return { arrow: "▲", text: `Up from none in ${prevTitle}` };
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return { arrow: "–", text: `No change on ${prevTitle}` };
  return pct > 0 ? { arrow: "▲", text: `Up ${pct}% on ${prevTitle}` } : { arrow: "▼", text: `Down ${Math.abs(pct)}% on ${prevTitle}` };
}
