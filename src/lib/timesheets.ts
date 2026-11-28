import "server-only";
import { db } from "./db";

/** `account` is false for someone added to the timesheet who has no staff account (they cannot sign in). */
export type TimesheetPerson = {
  id: string;
  name: string;
  /** On the timesheet normally. False for someone shown only because they have hours in this period. */
  active: boolean;
  account: boolean;
  /** "Inactive" (account deactivated), "Removed" (taken off the timesheet), or null. */
  status: "Inactive" | "Removed" | null;
};
export type Timesheet = {
  people: TimesheetPerson[];
  /** `${userId}|${day}` -> hours */
  hours: Map<string, number>;
};

/**
 * Everyone who should appear on a timesheet for the period: all active people, plus anyone now deactivated
 * who has hours in it (so an old period still adds up for payroll).
 */
export async function listTimesheetPeople(from: string, to: string): Promise<TimesheetPerson[]> {
  const { rows } = await db().query<TimesheetPerson>(
    `SELECT * FROM (
     SELECT id, name, (active AND NOT timesheet_hidden) AS active, true AS account,
            CASE WHEN NOT active THEN 'Inactive' WHEN timesheet_hidden THEN 'Removed' END AS status
       FROM users
      WHERE (active AND NOT timesheet_hidden) OR id IN (SELECT user_id FROM timesheet_entries WHERE user_id IS NOT NULL AND day BETWEEN $1::date AND $2::date)
     UNION ALL
     SELECT id, name, active, false AS account, CASE WHEN NOT active THEN 'Removed' END AS status
       FROM timesheet_people
      WHERE active OR id IN (SELECT person_id FROM timesheet_entries WHERE person_id IS NOT NULL AND day BETWEEN $1::date AND $2::date)
     ) p ORDER BY lower(name), account DESC`,
    [from, to]
  );
  return rows;
}

export type TimesheetManageRow = { id: string; name: string; account: boolean; onSheet: boolean; days: number };

/**
 * Everyone an admin can add to or take off the timesheet: active staff accounts and every person added without one.
 * `days` is how many days of hours are saved for them (shown before a permanent delete).
 */
export async function listTimesheetManage(): Promise<TimesheetManageRow[]> {
  const { rows } = await db().query<TimesheetManageRow>(
    `SELECT * FROM (
       SELECT u.id, u.name, true AS account, NOT u.timesheet_hidden AS "onSheet",
              (SELECT count(*)::int FROM timesheet_entries t WHERE t.user_id = u.id) AS days
         FROM users u WHERE u.active
       UNION ALL
       SELECT p.id, p.name, false AS account, p.active AS "onSheet",
              (SELECT count(*)::int FROM timesheet_entries t WHERE t.person_id = p.id) AS days
         FROM timesheet_people p
     ) m ORDER BY account ASC, lower(name)`
  );
  return rows;
}

export async function loadTimesheet(from: string, to: string): Promise<Timesheet> {
  const [people, entries] = await Promise.all([
    listTimesheetPeople(from, to),
    db().query<{ owner: string; day: string; hours: string | number }>(
      "SELECT COALESCE(user_id, person_id) AS owner, day, hours FROM timesheet_entries WHERE day BETWEEN $1::date AND $2::date",
      [from, to]
    ),
  ]);
  const hours = new Map<string, number>();
  for (const e of entries.rows) hours.set(`${e.owner}|${e.day}`, Number(e.hours)); // numeric arrives as text
  return { people, hours };
}

/** Totals used by both the page and the PDF. */
export function totals(sheet: Timesheet, days: string[]) {
  const perPerson = new Map<string, { hours: number; daysWorked: number }>();
  const perDay = new Map<string, number>();
  let grand = 0;
  for (const p of sheet.people) {
    let h = 0;
    let worked = 0;
    for (const d of days) {
      const v = sheet.hours.get(`${p.id}|${d}`);
      if (v === undefined) continue;
      h += v;
      if (v > 0) worked++;
      perDay.set(d, (perDay.get(d) ?? 0) + v);
    }
    perPerson.set(p.id, { hours: h, daysWorked: worked });
    grand += h;
  }
  return { perPerson, perDay, grand };
}
