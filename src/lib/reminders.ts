import { db } from "@/lib/db";
import { addDays, toDate } from "@/lib/dates";
import { DATE_KINDS } from "@/lib/van-dates-shared";
import type { CalendarEvent, EventType } from "@/lib/events";

/**
 * Repeating reminders on the Calendar (the dashboard Calendar box and the Calendar page). They are worked out from the rules
 * below for whatever dates are on screen, so nothing is saved and nothing runs on a timer. Reminders marked adminOnly are only
 * ever returned to administrators (the check is here, on the server, not in the page). Birthdays, the ICO date and the weekly,
 * monthly, quarterly and yearly jobs all come from here; van dates come from the Van Compliance records.
 *
 * To change a day or add a reminder, edit the RULES list. Nothing before FIRST_DAY is shown.
 */
const FIRST_DAY = "2026-12-28";

const SUN = 0, FRI = 5, SAT = 6;

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const dow = (d: string) => toDate(d).getUTCDay();
const daysBetween = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86_400_000);
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The nth (1 to 5) given weekday of a month, e.g. the 3rd Sunday. */
function nthWeekday(y: number, m: number, weekday: number, n: number): string {
  const first = dow(ymd(y, m, 1));
  return ymd(y, m, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7);
}
/** The last given weekday of a month, e.g. the last Friday. */
function lastWeekday(y: number, m: number, weekday: number): string {
  const last = daysInMonth(y, m);
  return ymd(y, m, last - ((dow(ymd(y, m, last)) - weekday + 7) % 7));
}
/** The given weekday that falls on days a to b of a month (a 7-day window holds each weekday exactly once). */
function weekdayBetween(y: number, m: number, weekday: number, a: number): string {
  return addDays(ymd(y, m, a), (weekday - dow(ymd(y, m, a)) + 7) % 7);
}

type Rule = {
  key: string;
  title: string;
  type: Extract<EventType, "task" | "reminder" | "birthday">;
  adminOnly: boolean;
  notes: string;
  /** A yearly renewal: administrators also get in-app notifications 14 days before, 7 days before and on the day (see sendRenewalReminders). */
  renewal?: boolean;
  /** Dates in [from, to] (inclusive) when this reminder appears. `monthDay(y, m)` rules are asked for each month in range. */
  dates: (from: string, to: string) => string[];
};

// ---- ways a rule can repeat
const inRange = (list: string[], from: string, to: string) => list.filter((d) => d >= from && d <= to);
const eachMonth = (from: string, to: string, f: (y: number, m: number) => string[]) => {
  const out: string[] = [];
  const start = addDays(from, -31), end = addDays(to, 31); // a little extra, because some dates move into the next month
  for (let y = Number(start.slice(0, 4)), m = Number(start.slice(5, 7)); ymd(y, m, 1) <= end; m === 12 ? (y++, (m = 1)) : m++) out.push(...f(y, m));
  return inRange(out, from, to);
};
const weekly = (weekday: number) => (from: string, to: string) => {
  const out: string[] = [];
  for (let d = addDays(from, (weekday - dow(from) + 7) % 7); d <= to; d = addDays(d, 7)) out.push(d);
  return out;
};
/** Every `weeks` weeks, counted from `anchor` (a date on the right weekday). */
const everyWeeks = (weeks: number, anchor: string) => (from: string, to: string) => {
  const step = weeks * 7;
  const first = daysBetween(anchor, from);
  const skip = ((-first % step) + step) % step;
  const out: string[] = [];
  for (let d = addDays(from, skip); d <= to; d = addDays(d, step)) out.push(d);
  return out;
};
const monthly = (f: (y: number, m: number) => string) => (from: string, to: string) => eachMonth(from, to, (y, m) => [f(y, m)]);
/** In the listed months of every year. */
const inMonths = (months: number[], f: (y: number, m: number) => string) => (from: string, to: string) =>
  eachMonth(from, to, (y, m) => (months.includes(m) ? [f(y, m)] : []));
const yearly = (m: number, d: number) => (from: string, to: string) => eachMonth(from, to, (y, mm) => (mm === m ? [ymd(y, m, d)] : []));
const once = (day: string) => (from: string, to: string) => inRange([day], from, to);

const ADMIN = true;
const ALL = false;
const LAST_FRIDAY = monthly((y, m) => lastWeekday(y, m, FRI));

const VEHICLE_CHECK = `- Complete via portal
- Ensure vehicle is in clean condition throughout and fit for purpose
- Check all safety equipment is onboard. To include, fire extinguisher, ratchet straps, spare PPE, first aid kit
- Check vehicle fluids: oil, screenwash and AdBlue`;

// Where the sheet gave no exact day, the choices made are listed in the README ("Repeating calendar reminders").
const RULES: Rule[] = [
  { key: "cash-count", title: "Weekly Cash Count", type: "task", adminOnly: ADMIN, dates: weekly(SUN),
    notes: "Count weekly cash and compare to the cash ledger (chart of accounts) via the post office." },
  { key: "mgmt-accounts", title: "Monthly Management Accounts Reconciliation", type: "task", adminOnly: ADMIN, dates: everyWeeks(4, "2027-01-10"),
    notes: "- Last 30 days of transactions to be reconciled in the accounting system\n- Discrepancies to be resolved\n- Clear all bank transactions or payments outstanding" },
  { key: "crm", title: "Reconcile CRM Records", type: "task", adminOnly: ADMIN, dates: everyWeeks(4, "2027-01-17"),
    notes: "- Check all CRM records are tagged and notes uploaded accordingly\n- Ensure clear feed of information across all systems\n- Ensure client contact information is up to date" },
  { key: "job-images", title: "Job Images attached to Reports and Portal", type: "task", adminOnly: ADMIN, dates: weekly(SUN),
    notes: "- Ensure all job images have been uploaded and transferred to the portal\n- All job reports to have images attached" },
  { key: "invoice-monthly", title: "Invoice Monthly Clients", type: "task", adminOnly: ADMIN, dates: everyWeeks(4, "2027-01-03"),
    notes: "Invoice clients who pay monthly." },
  { key: "equipment", title: "Equipment Maintenance", type: "reminder", adminOnly: ALL, dates: LAST_FRIDAY,
    notes: "- All equipment checks to be completed: hand tools, lawn mowers, petrol equipment\n- Log any faults via the portal\n- Log any spare parts delivered during the month" },
  { key: "van-lo18", title: "Vehicle Check: LO18 XTS", type: "reminder", adminOnly: ALL, dates: LAST_FRIDAY, notes: VEHICLE_CHECK },
  { key: "van-ve69", title: "Vehicle Check: VE69 GSV", type: "reminder", adminOnly: ALL, dates: LAST_FRIDAY, notes: VEHICLE_CHECK },
  { key: "waste", title: "Waste Compliance", type: "task", adminOnly: ADMIN, dates: weekly(SUN),
    notes: "- Ensure all waste forms are in the system and assigned to clients for the upcoming week\n- Any waste variations accounted for" },
  { key: "payments-review", title: "Payments Review", type: "task", adminOnly: ADMIN, dates: monthly((y, m) => nthWeekday(y, m, SUN, 3)),
    notes: "- Ensure payment data is tracking accurately across Hubscape and the accounting software\n- Ensure cash flow is sustainable through the upcoming payday" },
  { key: "print-reports", title: "Print Monthly Reports", type: "task", adminOnly: ADMIN, dates: monthly((y, m) => nthWeekday(y, m, SUN, 1)),
    notes: "- Bank statements (including H&G)\n- Card machine monthly report" },
  { key: "stock-take", title: "Stock Take", type: "task", adminOnly: ADMIN, dates: inMonths([3, 6, 9, 12], (y, m) => lastWeekday(y, m, SAT)),
    notes: "Full stock check, logged via the portal (Stock, then Update quantity for each item)." },
  { key: "goals", title: "Review Goals and Progress", type: "task", adminOnly: ADMIN, dates: inMonths([1, 3, 5, 7, 9, 11], (y, m) => nthWeekday(y, m, SUN, 2)),
    notes: "- Compare and track against yearly goals\n- Actions, blockers and at risk targets" },
  { key: "assets", title: "Asset Tracker", type: "task", adminOnly: ADMIN, dates: inMonths([1, 4, 7, 10], (y, m) => lastWeekday(y, m, SUN)),
    notes: "Update and record any changes with company assets." },
  // The Wednesday two days before the penultimate Friday of the month.
  { key: "paye", title: "Prepare PAYE Data", type: "task", adminOnly: ADMIN, dates: monthly((y, m) => addDays(addDays(lastWeekday(y, m, FRI), -7), -2)),
    notes: "- Prepare staff PAYE data to be sent to the accountant\n- Ensure figures have been rounded accordingly" },
  { key: "suppliers", title: "Update/Review Supplier Spreadsheet", type: "task", adminOnly: ADMIN, dates: inMonths([1, 4, 7, 10], (y, m) => nthWeekday(y, m, SAT, 2)),
    notes: "Ensure all new suppliers and account credentials are recorded." },
  { key: "fuel", title: "Check Fuel Reports", type: "task", adminOnly: ADMIN, dates: monthly((y, m) => nthWeekday(y, m, SAT, 1)),
    notes: "- Compare fuel delivery notes to the UK Fuels report\n- Ensure there are no discrepancies" },
  { key: "ico", title: "ICO Registration Reminder", type: "task", adminOnly: ADMIN, renewal: true, dates: once("2027-12-01"),
    notes: "ICO registration renews soon: take action now." },
  { key: "hs-review", title: "Health and Safety Review", type: "task", adminOnly: ADMIN, dates: inMonths([7], (y, m) => nthWeekday(y, m, SAT, 1)),
    notes: "- Complete annual review of health and safety procedures, policy and risk assessments\n- Notify team of any changes or adjustments\n- Decide and use an external review if required" },
  { key: "web-policies", title: "Website Policy Review", type: "task", adminOnly: ADMIN, dates: inMonths([11], (y, m) => nthWeekday(y, m, SAT, 1)),
    notes: "- Review each policy and update accordingly\n- Ensure all policies align with all other policies, terms and procedures" },
  { key: "insurance", title: "Insurance Renewal", type: "task", adminOnly: ADMIN, renewal: true, dates: inMonths([3], (y, m) => weekdayBetween(y, m, SAT, 12)),
    notes: "Review Public and Employee Insurance policies and obtain renewal quotes." },
  // Team birthdays, every year. (A birthday already added by hand on the same day is not shown twice.)
  ...([["Joe", 11, 6], ["Ali", 7, 31], ["Phil", 8, 12], ["Paul", 1, 7], ["Ruth", 5, 20], ["Steve", 7, 3], ["Archie", 7, 12]] as const).map(([name, m, d]): Rule => ({
    key: `birthday-${name.toLowerCase()}`, title: `${name}'s birthday`, type: "birthday", adminOnly: ALL, dates: yearly(m, d), notes: "",
  })),
];

/**
 * The repeating reminders falling between two dates, for the person looking. Administrators get every reminder; everyone else
 * only those marked for all staff. `manual` is the events already saved for the same dates, used to avoid a double birthday.
 */
export async function reminderEvents(from: string, to: string, isAdmin: boolean, manual: CalendarEvent[] = []): Promise<CalendarEvent[]> {
  const start = from < FIRST_DAY ? FIRST_DAY : from;
  const out: CalendarEvent[] = [];
  if (start <= to) {
    for (const r of RULES) {
      if (r.adminOnly && !isAdmin) continue;
      const first = r.key.startsWith("birthday-") ? r.title.split("'")[0].toLowerCase() : "";
      for (const d of r.dates(start, to)) {
        if (first && manual.some((e) => e.type === "birthday" && e.event_date === d && e.title.toLowerCase().includes(first))) continue;
        out.push({ id: `gen:${r.key}:${d}`, title: r.title, type: r.type, event_date: d, start_time: null, meeting_url: null, notes: r.notes, generated: true });
      }
    }
    out.push(...(await vanDateEvents(start, to)));
  }
  return out;
}

/** Each active van's road tax, MOT, service, insurance and warranty dates, for everyone to see (the same dates as Van Compliance). */
async function vanDateEvents(from: string, to: string): Promise<CalendarEvent[]> {
  const { rows } = await db().query<{ van_id: string; registration: string; kind: string; due: string }>(
    `SELECT d.van_id, v.registration, d.kind, d.due_date::text AS due
       FROM van_dates d JOIN vans v ON v.id = d.van_id
      WHERE v.active AND d.due_date BETWEEN $1::date AND $2::date ORDER BY d.due_date`,
    [from, to]
  );
  return rows.map((r) => {
    const label = DATE_KINDS.find((k) => k.key === r.kind)?.label ?? r.kind;
    return {
      id: `gen:van:${r.van_id}:${r.kind}:${r.due}`, title: r.kind === "warranty" ? `Warranty expires: ${r.registration}` : `${label} due: ${r.registration}`, type: "reminder" as const, event_date: r.due, start_time: null,
      meeting_url: null, notes: "Date from Van Compliance. Update it there once it has been renewed.", generated: true,
    };
  });
}

/** Saved events and repeating reminders together, in date order. */
export function mergeEvents(saved: CalendarEvent[], generated: CalendarEvent[]): CalendarEvent[] {
  return [...saved, ...generated].sort((a, b) =>
    a.event_date.localeCompare(b.event_date) || (a.start_time ?? "").localeCompare(b.start_time ?? "") || a.title.localeCompare(b.title, "en-GB")
  );
}

const todayLondon = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const fmtDay = (d: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(toDate(d));
let lastRenewalRun = 0;

/**
 * In-app notifications for the administrators about the yearly renewals on the Calendar (ICO registration and insurance renewal):
 * one 14 days before, one 7 days before and one on the day. There is no timer in the app, so this runs when an administrator
 * opens a page (at most every 10 minutes, or straight away when `force` is set, as the optional cron address does). Each
 * reminder is recorded in renewal_reminders when it is sent, so it is never sent twice. A renewal first seen inside 7 days
 * gets the 7 day reminder only, and so on. Van road tax, MOT, service, insurance and warranty dates do the same in vans.ts.
 */
export async function sendRenewalReminders(force = false): Promise<void> {
  if (!force && Date.now() - lastRenewalRun < 10 * 60 * 1000) return;
  lastRenewalRun = Date.now();
  const today = todayLondon();
  for (const rule of RULES) {
    if (!rule.renewal) continue;
    for (const due of rule.dates(today, addDays(today, 14))) {
      const left = daysBetween(today, due);
      const stage = left <= 0 ? 0 : left <= 7 ? 7 : 14;
      const when = left <= 0 ? "is today" : `is on ${fmtDay(due)} (${left} ${left === 1 ? "day" : "days"})`;
      const message = `${rule.title} ${when}. ${rule.notes}`;
      await db().query(
        `WITH ins AS (
           INSERT INTO renewal_reminders (rule_key, due_date, days_before) VALUES ($1, $2::date, $3)
           ON CONFLICT (rule_key, due_date, days_before) DO NOTHING RETURNING id
         )
         INSERT INTO notifications (user_id, message, link, ref_id, needs_action)
         SELECT a.id, $4, '/calendar', i.id, false FROM ins i CROSS JOIN users a WHERE a.role = 'admin' AND a.active`,
        [rule.key, due, stage, message]
      );
    }
  }
}
