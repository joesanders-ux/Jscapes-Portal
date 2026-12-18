import "server-only";
import { db } from "./db";
import { addDays, addMonths, fmtMonth, startOfMonth, todayLondon } from "./dates";
import { REMINDER_DAY } from "./availability-shared";
import { mailConfigured, sendEmail } from "./mail";

export type AvailabilityReminder = { monthLabel: string; monthStart: string; submittedDays: number; totalDays: number; overdue: boolean };

/**
 * The monthly reminder: has this person entered every day of NEXT month yet?
 * Returns null when they have. It counts as overdue once the 15th has passed.
 */
export async function availabilityReminder(userId: string): Promise<AvailabilityReminder | null> {
  const today = todayLondon();
  const monthStart = addMonths(startOfMonth(today), 1);
  const totalDays = Number(addDays(addMonths(monthStart, 1), -1).slice(8));
  const { rows } = await db().query<{ n: number }>(
    "SELECT count(*)::int AS n FROM availability_days WHERE user_id = $1 AND day >= $2::date AND day < $3::date",
    [userId, monthStart, addMonths(monthStart, 1)]
  );
  const submittedDays = rows[0].n;
  if (submittedDays >= totalDays) return null;
  return { monthLabel: fmtMonth(monthStart), monthStart, submittedDays, totalDays, overdue: Number(today.slice(8)) > REMINDER_DAY };
}

export async function pendingChangeRequestCount(): Promise<number> {
  const { rows } = await db().query<{ n: number }>("SELECT count(*)::int AS n FROM availability_change_requests WHERE state = 'pending'");
  return rows[0].n;
}

let lastPromptRun = 0;

/**
 * Prompts people who have not entered every day of NEXT month: an in-app notification and, if email is set up, an
 * email. There is no timer in the app, so this runs when anyone opens a page (at most every 10 minutes) and when the
 * optional /api/cron/availability-reminders address is called. Each prompt is sent once per person, per month, per
 * stage: from the 1st ("start"), from the 10th ("due soon") and from the 16th ("overdue", after the 15th deadline).
 * Only the current stage is sent, so someone who is late is not sent the earlier ones as well. Active people only.
 */
export async function sendAvailabilityPrompts(force = false): Promise<{ prompted: number; emailed: number }> {
  if (!force && Date.now() - lastPromptRun < 10 * 60 * 1000) return { prompted: 0, emailed: 0 };
  lastPromptRun = Date.now();
  const { rows } = await db().query<{ id: string; name: string; email: string; month: string; stage: string; done: number; total: number }>(
    `WITH target AS (
       SELECT (date_trunc('month', now() AT TIME ZONE 'Europe/London') + interval '1 month')::date AS m,
              extract(day FROM (now() AT TIME ZONE 'Europe/London'))::int AS dom
     ), stage AS (
       SELECT m, CASE WHEN dom > $1::int THEN 'overdue' WHEN dom >= $2::int THEN 'due_soon' ELSE 'start' END AS stage,
              extract(day FROM (m + interval '1 month' - interval '1 day'))::int AS total
         FROM target
     ), need AS (
       SELECT u.id, u.name, u.email, s.m, s.stage, s.total,
              (SELECT count(*) FROM availability_days d WHERE d.user_id = u.id AND d.day >= s.m AND d.day < (s.m + interval '1 month')::date)::int AS done
         FROM users u, stage s WHERE u.active
     ), todo AS (SELECT * FROM need WHERE done < total),
     ins AS (
       INSERT INTO availability_prompts (user_id, month, stage)
       SELECT id, m, stage FROM todo
       ON CONFLICT (user_id, month, stage) DO NOTHING
       RETURNING id AS prompt_id, user_id
     ), notes AS (
       INSERT INTO notifications (user_id, message, link, ref_id, needs_action)
       SELECT t.id,
              CASE t.stage
                WHEN 'overdue'  THEN 'Your availability for ' || to_char(t.m, 'FMMonth YYYY') || ' is overdue (it was due by the ' || $1::int || 'th). '
                WHEN 'due_soon' THEN 'Reminder: please enter your availability for ' || to_char(t.m, 'FMMonth YYYY') || ' by the ' || $1::int || 'th. '
                ELSE 'Please enter your availability for ' || to_char(t.m, 'FMMonth YYYY') || ' by the ' || $1::int || 'th. '
              END || t.done || ' of ' || t.total || ' days entered.',
              '/availability?tab=mine&view=month&date=' || t.m, i.prompt_id, true
         FROM ins i JOIN todo t ON t.id = i.user_id
     )
     SELECT i.prompt_id AS id, t.name, t.email, t.m::text AS month, t.stage, t.done, t.total FROM ins i JOIN todo t ON t.id = i.user_id`,
    [REMINDER_DAY, REMINDER_DAY - 5]
  );

  let emailed = 0;
  if (rows.length > 0 && mailConfigured()) {
    const base = (process.env.APP_URL?.replace(/\/+$/, "")) || "https://staff.jscapesgls.com";
    for (const r of rows) {
      const label = fmtMonth(r.month);
      const first = r.name.split(" ")[0] || r.name;
      const text =
        `Hi ${first},\n\n` +
        (r.stage === "overdue"
          ? `Your availability for ${label} was due by the ${REMINDER_DAY}th and has not been fully entered yet.`
          : `Please enter your availability for ${label} by the ${REMINDER_DAY}th.`) +
        ` You have entered ${r.done} of ${r.total} days.\n\n` +
        `You can pick several days at once on the month calendar: ${base}/availability?tab=mine&view=month&date=${r.month}\n\n` +
        `Jscapes Staff Portal`;
      const subject = r.stage === "overdue" ? `Overdue: your availability for ${label}` : `Please enter your availability for ${label}`;
      if (await sendEmail(r.email, subject, text)) {
        emailed++;
        await db().query("UPDATE availability_prompts SET emailed = true WHERE id = $1", [r.id]);
      }
    }
  }
  return { prompted: rows.length, emailed };
}

/** Completes the "please enter your availability" notifications of anyone who has now entered every day of that month. */
export async function completeAvailabilityPrompts(userId: string): Promise<void> {
  await db().query(
    `UPDATE notifications n SET read_at = now()
       FROM availability_prompts p
      WHERE n.ref_id = p.id AND n.read_at IS NULL AND p.user_id = $1
        AND (SELECT count(*) FROM availability_days d WHERE d.user_id = p.user_id AND d.day >= p.month AND d.day < (p.month + interval '1 month')::date)
            >= extract(day FROM (p.month + interval '1 month' - interval '1 day'))`,
    [userId]
  );
}
