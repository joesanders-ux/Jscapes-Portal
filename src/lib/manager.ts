import "server-only";
import { db } from "./db";
import { addDays, todayLondon } from "./dates";
import { listDays } from "./timesheets-shared";

/**
 * ServiceM8 (REST API, https://developer.servicem8.com/docs/rest-overview). The key is a server-side environment
 * variable (SERVICEM8_API_KEY); nothing is stored in the code. Only reads are made.
 *
 * What is counted (from /jobactivity.json), by the day of the activity's start_date:
 *   appointments  scheduled bookings (activity_was_scheduled = 1), i.e. what ServiceM8 shows as a Scheduled Booking
 *   visits        recorded time on a job (activity_was_recorded = 1), i.e. someone checked in and did the visit
 * Inactive (deleted) records are ignored.
 */
const BASE = "https://api.servicem8.com/api_1.0";
export const serviceM8Configured = () => Boolean(process.env.SERVICEM8_API_KEY);

const truthy = (v: unknown) => v === true || v === 1 || v === "1" || v === "true";
const inactive = (v: unknown) => v === false || v === 0 || v === "0" || v === "false";

type Activity = { start_date?: unknown; active?: unknown; activity_was_scheduled?: unknown; activity_was_recorded?: unknown };

export type SyncResult = { ok: true; days: number } | { ok: false; error: string };

/**
 * Reads recent job activities and stores a count per day for appointments and visits. The first ever sync goes back a
 * year; later ones go back 60 days (to pick up changes). Days with none are stored as 0, so a cancelled booking drops out.
 */
export async function syncServiceM8(): Promise<SyncResult> {
  const key = process.env.SERVICEM8_API_KEY;
  if (!key) return { ok: false, error: "ServiceM8 is not connected. Add SERVICEM8_API_KEY to the server settings." };
  const today = todayLondon();

  await db().query(
    `INSERT INTO integration_sync (name, last_attempt_at) VALUES ('servicem8', now())
     ON CONFLICT (name) DO UPDATE SET last_attempt_at = now()`
  );
  const fail = async (error: string): Promise<SyncResult> => {
    await db().query("UPDATE integration_sync SET last_error = $1 WHERE name = 'servicem8'", [error.slice(0, 500)]);
    return { ok: false, error };
  };

  try {
    const prior = await db().query<{ last_success_at: Date | null }>("SELECT last_success_at FROM integration_sync WHERE name = 'servicem8'");
    const from = addDays(today, prior.rows[0]?.last_success_at ? -60 : -365);

    const url = `${BASE}/jobactivity.json?${new URLSearchParams({ $filter: `start_date gt '${from} 00:00:00'` })}`;
    const res = await fetch(url, { headers: { "X-API-Key": key, Accept: "application/json" }, signal: AbortSignal.timeout(20_000), cache: "no-store" });
    if (res.status === 401 || res.status === 403) return fail("ServiceM8 refused the API key. Check SERVICEM8_API_KEY, and that the key can read job activities.");
    if (!res.ok) return fail(`ServiceM8 answered with an error (${res.status}). Try again later.`);
    const rows: unknown = await res.json();
    if (!Array.isArray(rows)) return fail("ServiceM8 sent something unexpected back.");

    const appointments = new Map<string, number>();
    const visits = new Map<string, number>();
    for (const r of rows as Activity[]) {
      if (inactive(r.active)) continue;
      const day = typeof r.start_date === "string" ? r.start_date.slice(0, 10) : "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < from) continue;
      if (truthy(r.activity_was_scheduled)) appointments.set(day, (appointments.get(day) ?? 0) + 1);
      if (truthy(r.activity_was_recorded)) visits.set(day, (visits.get(day) ?? 0) + 1);
    }

    const metric: string[] = [];
    const days: string[] = [];
    const counts: number[] = [];
    const end = addDays(today, 60); // bookings already made for the next two months
    for (const d of listDays(from, end)) {
      metric.push("appointments"); days.push(d); counts.push(appointments.get(d) ?? 0);
      if (d <= today) { metric.push("visits"); days.push(d); counts.push(visits.get(d) ?? 0); }
    }
    await db().query(
      `INSERT INTO manager_metric_days (metric, day, count, source)
       SELECT t.m, t.d, t.c, 'servicem8' FROM unnest($1::text[], $2::date[], $3::int[]) AS t(m, d, c)
       ON CONFLICT (metric, day) DO UPDATE SET count = EXCLUDED.count, source = 'servicem8', updated_at = now()`,
      [metric, days, counts]
    );
    await db().query("UPDATE integration_sync SET last_success_at = now(), last_error = '' WHERE name = 'servicem8'");
    return { ok: true, days: days.length };
  } catch (err) {
    return fail(err instanceof Error && err.name === "TimeoutError" ? "ServiceM8 took too long to answer. Try again later." : "Could not reach ServiceM8. Try again later.");
  }
}
