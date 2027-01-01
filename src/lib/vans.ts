import "server-only";
import { db } from "./db";
import { DATE_KINDS, type DateKind } from "./van-dates-shared";

export type VanStatus = { id: string; registration: string; description: string; checked: boolean };

/**
 * Every active van and whether it has had a check this calendar month (UK time).
 * This is the monthly reminder: a van with `checked = false` is due.
 */
export async function monthlyVanStatus(): Promise<{ vans: VanStatus[]; due: VanStatus[]; monthLabel: string }> {
  const { rows } = await db().query<VanStatus>(
    `SELECT v.id, v.registration, v.description,
            EXISTS (
              SELECT 1 FROM van_checks c
               WHERE c.van_id = v.id
                 AND (c.checked_at AT TIME ZONE 'Europe/London') >= date_trunc('month', now() AT TIME ZONE 'Europe/London')
            ) AS checked
       FROM vans v
      WHERE v.active
      ORDER BY v.registration`
  );
  const monthLabel = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "Europe/London" }).format(new Date());
  return { vans: rows, due: rows.filter((v) => !v.checked), monthLabel };
}

export type VanDate = { kind: DateKind; due_date: string | null; reminders: boolean };

/** The four key dates for one van. A date that has not been set comes back with due_date null. */
export async function vanDates(vanId: string): Promise<VanDate[]> {
  const { rows } = await db().query<VanDate>("SELECT kind, due_date::text AS due_date, reminders FROM van_dates WHERE van_id = $1", [vanId]);
  return DATE_KINDS.map((k) => rows.find((r) => r.kind === k.key) ?? { kind: k.key, due_date: null, reminders: true });
}

/** For each van, how many of its dates are overdue (an ended warranty does not count) and how many are due within 30 days. */
export async function vanDateAttention(): Promise<Map<string, { overdue: number; soon: number }>> {
  const { rows } = await db().query<{ van_id: string; overdue: number; soon: number }>(
    `SELECT van_id,
            count(*) FILTER (WHERE due_date < (now() AT TIME ZONE 'Europe/London')::date AND kind <> 'warranty')::int AS overdue,
            count(*) FILTER (WHERE due_date >= (now() AT TIME ZONE 'Europe/London')::date
                               AND due_date <= (now() AT TIME ZONE 'Europe/London')::date + 30)::int AS soon
       FROM van_dates WHERE due_date IS NOT NULL GROUP BY van_id`
  );
  return new Map(rows.map((r) => [r.van_id, { overdue: r.overdue, soon: r.soon }]));
}

let lastReminderRun = 0;

/**
 * Sends the reminders: 14 days before, 7 days before and on the day (an overdue date gets the on-the-day one). There is no timer in the app, so this runs when an admin opens any page
 * (at most every 10 minutes, or straight away when `force` is set). It is safe to run any number of times: a
 * reminder is recorded when it is sent, so it is never sent twice for the same due date. A date first seen
 * inside 7 days gets the 7 day reminder only, and so on. Only active vans with reminders switched on are looked at.
 */
export async function sendVanDateReminders(force = false): Promise<void> {
  if (!force && Date.now() - lastReminderRun < 10 * 60 * 1000) return;
  lastReminderRun = Date.now();
  await db().query(
    `WITH due AS (
       SELECT d.van_id, d.kind, d.due_date,
              (d.due_date - (now() AT TIME ZONE 'Europe/London')::date) AS days_left
         FROM van_dates d JOIN vans v ON v.id = d.van_id
        WHERE v.active AND d.reminders AND d.due_date IS NOT NULL
          AND NOT (d.kind = 'warranty' AND d.due_date < (now() AT TIME ZONE 'Europe/London')::date) -- an ended warranty is not chased
     ), want AS (
       SELECT van_id, kind, due_date,
              CASE WHEN days_left <= 0 THEN 0 WHEN days_left <= 7 THEN 7 WHEN days_left <= 14 THEN 14 END AS days_before
         FROM due
     ), ins AS (
       INSERT INTO van_date_reminders (van_id, kind, due_date, days_before)
       SELECT van_id, kind, due_date, days_before FROM want WHERE days_before IS NOT NULL
       ON CONFLICT (van_id, kind, due_date, days_before) DO NOTHING
       RETURNING id, van_id, kind, due_date
     )
     INSERT INTO notifications (user_id, message, link, ref_id, needs_action)
     SELECT a.id,
            CASE i.kind WHEN 'road_tax' THEN 'Road tax' WHEN 'mot' THEN 'MOT' WHEN 'service' THEN 'Service' WHEN 'warranty' THEN 'Warranty expiry' ELSE 'Insurance' END
              || ' for ' || v.registration
              || CASE WHEN i.due_date < (now() AT TIME ZONE 'Europe/London')::date
                      THEN ' is overdue (was due ' || to_char(i.due_date, 'DD Mon YYYY') || ')'
                      WHEN i.due_date = (now() AT TIME ZONE 'Europe/London')::date THEN ' is due today'
                      ELSE ' is due on ' || to_char(i.due_date, 'DD Mon YYYY')
                           || ' (' || (i.due_date - (now() AT TIME ZONE 'Europe/London')::date)
                           || CASE WHEN i.due_date - (now() AT TIME ZONE 'Europe/London')::date = 1 THEN ' day)' ELSE ' days)' END END
              || '. Update the date once it is done.',
            '/vans/' || i.van_id, i.id, true
       FROM ins i JOIN vans v ON v.id = i.van_id
      CROSS JOIN users a WHERE a.role = 'admin' AND a.active`
  );
}
