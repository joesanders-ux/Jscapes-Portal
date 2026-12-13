import "server-only";
import { db } from "./db";
import { addDays, todayLondon } from "./dates";
import { listDays } from "./timesheets-shared";
import type { Metric } from "./manager-shared";

/**
 * Where each Manager Dashboard figure comes from. All keys are server-side environment variables; nothing is stored
 * in the code, and only reads are made.
 *
 *  GoHighLevel   GHL_API_TOKEN (a Private Integration token) and GHL_LOCATION_ID -> appointments booked
 *                GHL_ENQUIRIES_TOKEN (same location) -> enquiries received
 *  ServiceM8     SERVICEM8_API_KEY -> visits completed (and appointments, when GoHighLevel is not connected)
 *  by hand       everything else, and anything whose source is not connected
 */
export type Source = "ghl" | "servicem8" | "manual";
export const ghlConfigured = () => Boolean(process.env.GHL_API_TOKEN && process.env.GHL_LOCATION_ID);
export const enquiriesConfigured = () => Boolean(process.env.GHL_ENQUIRIES_TOKEN && process.env.GHL_LOCATION_ID);
export const serviceM8Configured = () => Boolean(process.env.SERVICEM8_API_KEY);

export function metricSource(m: Metric): Source {
  if (m === "appointments") return ghlConfigured() ? "ghl" : serviceM8Configured() ? "servicem8" : "manual";
  if (m === "enquiries") return enquiriesConfigured() ? "ghl" : "manual";
  if (m === "visits") return serviceM8Configured() ? "servicem8" : "manual";
  return "manual";
}

export type SyncResult = { ok: true; days: number } | { ok: false; error: string };
type Name = "ghl" | "ghl-enquiries" | "servicem8";

async function startAttempt(name: Name) {
  await db().query(
    `INSERT INTO integration_sync (name, last_attempt_at) VALUES ($1, now())
     ON CONFLICT (name) DO UPDATE SET last_attempt_at = now()`,
    [name]
  );
  const prior = await db().query<{ last_success_at: Date | null }>("SELECT last_success_at FROM integration_sync WHERE name = $1", [name]);
  return Boolean(prior.rows[0]?.last_success_at);
}
async function fail(name: Name, error: string): Promise<SyncResult> {
  await db().query("UPDATE integration_sync SET last_error = $2 WHERE name = $1", [name, error.slice(0, 500)]);
  return { ok: false, error };
}
async function finish(name: Name, source: Source, rows: { metric: string[]; days: string[]; counts: number[] }): Promise<SyncResult> {
  await db().query(
    `INSERT INTO manager_metric_days (metric, day, count, source)
     SELECT t.m, t.d, t.c, $4 FROM unnest($1::text[], $2::date[], $3::int[]) AS t(m, d, c)
     ON CONFLICT (metric, day) DO UPDATE SET count = EXCLUDED.count, source = EXCLUDED.source, updated_at = now()`,
    [rows.metric, rows.days, rows.counts, source]
  );
  await db().query("UPDATE integration_sync SET last_success_at = now(), last_error = '' WHERE name = $1", [name]);
  return { ok: true, days: rows.days.length };
}
const timeoutText = (err: unknown) => (err instanceof Error && err.name === "TimeoutError" ? "took too long to answer" : "could not be reached");

/* ------------------------------------------------------------------ ServiceM8 */
/**
 * ServiceM8 (https://developer.servicem8.com/docs/rest-overview), from /jobactivity.json by the day of start_date:
 *   appointments  scheduled bookings (activity_was_scheduled = 1)   (only when GoHighLevel is not connected)
 *   visits        recorded time on a job (activity_was_recorded = 1), i.e. someone checked in and did the visit
 * Inactive (deleted) records are ignored.
 */
const SM8 = "https://api.servicem8.com/api_1.0";
const truthy = (v: unknown) => v === true || v === 1 || v === "1" || v === "true";
const inactive = (v: unknown) => v === false || v === 0 || v === "0" || v === "false";
type Activity = { start_date?: unknown; active?: unknown; activity_was_scheduled?: unknown; activity_was_recorded?: unknown };

/** The first sync goes back a year; later ones 60 days. Days with none are stored as 0, so a cancelled booking drops out. */
export async function syncServiceM8(): Promise<SyncResult> {
  const key = process.env.SERVICEM8_API_KEY;
  if (!key) return { ok: false, error: "ServiceM8 is not connected. Add SERVICEM8_API_KEY to the server settings." };
  const today = todayLondon();
  const before = await startAttempt("servicem8");
  try {
    const from = addDays(today, before ? -60 : -365);
    const url = `${SM8}/jobactivity.json?${new URLSearchParams({ $filter: `start_date gt '${from} 00:00:00'` })}`;
    const res = await fetch(url, { headers: { "X-API-Key": key, Accept: "application/json" }, signal: AbortSignal.timeout(20_000), cache: "no-store" });
    if (res.status === 401 || res.status === 403) return fail("servicem8", "ServiceM8 refused the API key. Check SERVICEM8_API_KEY, and that the key can read job activities.");
    if (!res.ok) return fail("servicem8", `ServiceM8 answered with an error (${res.status}). Try again later.`);
    const rows: unknown = await res.json();
    if (!Array.isArray(rows)) return fail("servicem8", "ServiceM8 sent something unexpected back.");

    const appointments = new Map<string, number>();
    const visits = new Map<string, number>();
    for (const r of rows as Activity[]) {
      if (inactive(r.active)) continue;
      const day = typeof r.start_date === "string" ? r.start_date.slice(0, 10) : "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < from) continue;
      if (truthy(r.activity_was_scheduled)) appointments.set(day, (appointments.get(day) ?? 0) + 1);
      if (truthy(r.activity_was_recorded)) visits.set(day, (visits.get(day) ?? 0) + 1);
    }
    const out = { metric: [] as string[], days: [] as string[], counts: [] as number[] };
    for (const d of listDays(from, addDays(today, 60))) {
      if (!ghlConfigured()) { out.metric.push("appointments"); out.days.push(d); out.counts.push(appointments.get(d) ?? 0); }
      if (d <= today) { out.metric.push("visits"); out.days.push(d); out.counts.push(visits.get(d) ?? 0); }
    }
    return await finish("servicem8", "servicem8", out);
  } catch (err) {
    return fail("servicem8", `ServiceM8 ${timeoutText(err)}. Try again later.`);
  }
}

/* ---------------------------------------------------------------- GoHighLevel */
/**
 * GoHighLevel API v2 (https://services.leadconnectorhq.com), Authorization: Bearer <Private Integration token>.
 * The token needs the read scopes for calendars and calendar events. Every calendar in the location is listed, then
 * its events are read a month at a time (the events call needs a calendar, user or group plus a start and end time in
 * milliseconds). Appointments booked = events counted on the day they start; cancelled and invalid ones are left out.
 */
const GHL = "https://services.leadconnectorhq.com";
type GhlEvent = { id?: unknown; startTime?: unknown; appointmentStatus?: unknown; status?: unknown };

/** The London date an event starts on. A time with a zone ("...Z") is converted; one without is taken as it is written. */
function eventDay(v: unknown): string | null {
  if (typeof v === "number") return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date(v));
  if (typeof v !== "string") return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(v) && !/(Z|[+-]\d{2}:?\d{2})$/.test(v)) return v.slice(0, 10);
  const t = new Date(v);
  return Number.isNaN(t.getTime()) ? null : new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(t);
}
const cancelled = (e: GhlEvent) => /^(cancel+ed|invalid)$/i.test(String(e.appointmentStatus ?? e.status ?? ""));

export async function syncGhl(): Promise<SyncResult> {
  const token = process.env.GHL_API_TOKEN;
  const locationId = process.env.GHL_LOCATION_ID;
  if (!token || !locationId) return { ok: false, error: "GoHighLevel is not connected. Add GHL_API_TOKEN and GHL_LOCATION_ID to the server settings." };
  const today = todayLondon();
  const before = await startAttempt("ghl");
  const headers = { Authorization: `Bearer ${token}`, Version: "2021-04-15", Accept: "application/json" };
  const get = (path: string, q: Record<string, string>) =>
    fetch(`${GHL}${path}?${new URLSearchParams(q)}`, { headers, signal: AbortSignal.timeout(20_000), cache: "no-store" });
  const refused = "GoHighLevel refused the token. Check GHL_API_TOKEN, and that it can read calendars and calendar events.";

  try {
    const from = addDays(today, before ? -60 : -365);
    const to = addDays(today, 60);

    const cal = await get("/calendars/", { locationId });
    if (cal.status === 401 || cal.status === 403) return fail("ghl", refused);
    if (!cal.ok) return fail("ghl", `GoHighLevel answered with an error (${cal.status}) when listing calendars. Check GHL_LOCATION_ID.`);
    const calJson = (await cal.json()) as { calendars?: { id?: unknown }[] };
    const calendars = (calJson.calendars ?? []).map((c) => c.id).filter((id): id is string => typeof id === "string");
    if (calendars.length === 0) return fail("ghl", "GoHighLevel has no calendars for that location, so there are no appointments to count.");

    // Month-long windows, as milliseconds. Each event is counted once, even if it turns up in two windows.
    const windows: [number, number][] = [];
    for (let s = from; s <= to; s = addDays(s, 31)) {
      const e = addDays(s, 31) > addDays(to, 1) ? addDays(to, 1) : addDays(s, 31);
      windows.push([Date.parse(`${s}T00:00:00Z`), Date.parse(`${e}T00:00:00Z`)]);
    }
    const seen = new Set<string>();
    const perDay = new Map<string, number>();
    for (const calendarId of calendars) {
      const results = await Promise.all(windows.map(([a, b]) => get("/calendars/events", { locationId, calendarId, startTime: String(a), endTime: String(b) })));
      for (const r of results) {
        if (r.status === 401 || r.status === 403) return fail("ghl", refused);
        if (!r.ok) return fail("ghl", `GoHighLevel answered with an error (${r.status}) when reading appointments.`);
        const body = (await r.json()) as { events?: GhlEvent[] };
        for (const e of body.events ?? []) {
          if (cancelled(e)) continue;
          const key = `${calendarId}|${typeof e.id === "string" ? e.id : JSON.stringify(e)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const day = eventDay(e.startTime);
          if (day && day >= from && day <= to) perDay.set(day, (perDay.get(day) ?? 0) + 1);
        }
      }
    }
    const out = { metric: [] as string[], days: [] as string[], counts: [] as number[] };
    for (const d of listDays(from, to)) { out.metric.push("appointments"); out.days.push(d); out.counts.push(perDay.get(d) ?? 0); }
    return await finish("ghl", "ghl", out);
  } catch (err) {
    return fail("ghl", `GoHighLevel ${timeoutText(err)}. Try again later.`);
  }
}

/**
 * Enquiries received, from GoHighLevel, counted as the number of different people who got in touch on a day by any
 * route: an inbound text or chat message, an inbound call, an inbound email, or a form submission. One person
 * who sends five messages in a day is one enquiry. The first update goes back 90 days, later ones 14.
 * Messages come from the conversations export (newest first, so reading stops once it is past the start date) and forms
 * from the form submissions list. The token needs the scopes conversations/message.readonly and forms.readonly.
 */
type GhlMessage = { id?: unknown; contactId?: unknown; dateAdded?: unknown; direction?: unknown };
type GhlSubmission = { id?: unknown; contactId?: unknown; createdAt?: unknown };
const MAX_PAGES = 60;

export async function syncGhlEnquiries(): Promise<SyncResult> {
  const token = process.env.GHL_ENQUIRIES_TOKEN;
  const locationId = process.env.GHL_LOCATION_ID;
  if (!token || !locationId) return { ok: false, error: "Enquiries are not connected. Add GHL_ENQUIRIES_TOKEN and GHL_LOCATION_ID to the server settings." };
  const today = todayLondon();
  const before = await startAttempt("ghl-enquiries");
  const from = addDays(today, before ? -14 : -90);
  const refused = "GoHighLevel refused the enquiries token. Check GHL_ENQUIRIES_TOKEN, and that it can read conversation messages and forms.";
  const get = (path: string, version: string, q: Record<string, string>) =>
    fetch(`${GHL}${path}?${new URLSearchParams(q)}`, {
      headers: { Authorization: `Bearer ${token}`, Version: version, Accept: "application/json" },
      signal: AbortSignal.timeout(25_000),
      cache: "no-store",
    });

  const people = new Map<string, Set<string>>(); // day -> who got in touch
  const note = (day: string | null, who: unknown, fallback: unknown) => {
    if (!day || day < from || day > today) return;
    const key = typeof who === "string" && who ? who : typeof fallback === "string" && fallback ? `item-${fallback}` : `item-${Math.random()}`;
    if (!people.has(day)) people.set(day, new Set());
    people.get(day)!.add(key);
  };

  try {
    // Messages, calls and emails. With no channel the export gives every channel except email; email is asked for on its own.
    for (const channel of [undefined, "Email"]) {
      let cursor: string | undefined;
      for (let pages = 1; ; pages++) {
        const res = await get("/conversations/messages/export", "2021-04-15", {
          locationId, limit: "1000", sortBy: "createdAt", sortOrder: "desc", ...(channel ? { channel } : {}), ...(cursor ? { cursor } : {}),
        });
        if (res.status === 401 || res.status === 403) return fail("ghl-enquiries", refused);
        if (!res.ok) return fail("ghl-enquiries", `GoHighLevel answered with an error (${res.status}) when reading messages. Check GHL_LOCATION_ID.`);
        const body = (await res.json()) as { messages?: GhlMessage[]; nextCursor?: string | null };
        const msgs = body.messages ?? [];
        let allOld = true;
        for (const m of msgs) {
          const day = eventDay(m.dateAdded);
          if (day && day >= from) allOld = false;
          if (String(m.direction ?? "").toLowerCase() === "inbound") note(day, m.contactId, m.id);
        }
        if (msgs.length === 0 || allOld || !body.nextCursor) break;
        if (pages >= MAX_PAGES) return fail("ghl-enquiries", "There are too many messages to read in one go. Try Update now again in a few minutes.");
        cursor = body.nextCursor;
      }
    }

    // Form submissions.
    for (let page = 1; ; page++) {
      const res = await get("/forms/submissions", "2021-07-28", { locationId, startAt: from, endAt: today, limit: "100", page: String(page) });
      if (res.status === 401 || res.status === 403) return fail("ghl-enquiries", refused);
      if (!res.ok) return fail("ghl-enquiries", `GoHighLevel answered with an error (${res.status}) when reading form submissions.`);
      const body = (await res.json()) as { submissions?: GhlSubmission[]; meta?: { nextPage?: number | null } };
      for (const f of body.submissions ?? []) note(eventDay(f.createdAt), f.contactId, f.id);
      if (!body.meta?.nextPage || page >= MAX_PAGES) break;
    }

    const out = { metric: [] as string[], days: [] as string[], counts: [] as number[] };
    for (const d of listDays(from, today)) { out.metric.push("enquiries"); out.days.push(d); out.counts.push(people.get(d)?.size ?? 0); }
    return await finish("ghl-enquiries", "ghl", out);
  } catch (err) {
    return fail("ghl-enquiries", `GoHighLevel ${timeoutText(err)}. Try again later.`);
  }
}

/** Updates every connected source. Returns the first problem, if any. */
export async function syncAll(): Promise<SyncResult> {
  let error: string | undefined;
  let days = 0;
  if (ghlConfigured()) { const r = await syncGhl(); if (r.ok) days += r.days; else error ??= r.error; }
  if (enquiriesConfigured()) { const r = await syncGhlEnquiries(); if (r.ok) days += r.days; else error ??= r.error; }
  if (serviceM8Configured()) { const r = await syncServiceM8(); if (r.ok) days += r.days; else error ??= r.error; }
  return error ? { ok: false, error } : { ok: true, days };
}
