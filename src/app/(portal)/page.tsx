import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { monthlyVanStatus } from "@/lib/vans";
import { equipmentFormsDue } from "@/lib/equipment";
import { CATEGORIES } from "@/lib/equipment-shared";
import { availabilityReminder, pendingChangeRequestCount } from "@/lib/availability";
import { hiddenShiftSummary, unreadNotifications } from "@/lib/shifts";
import { markAllNotificationsRead, markNotificationRead } from "@/app/(portal)/notifications/actions";
import { clearEmployeeOfMonth, createPost, deletePost, setEmployeeOfMonth, togglePin } from "@/app/actions";
import { EventBadge } from "@/components/EventBadge";
import { FormDialog } from "@/components/FormDialog";
import { fmtTime, type CalendarEvent } from "@/lib/events";
import { addDays, fmtLong, fmtMonth, todayLondon } from "@/lib/dates";

type Post = { id: string; title: string; body: string; pinned: boolean; created_at: Date; author: string | null };

export default async function DashboardPage() {
  const user = await requireUser();
  const { rows } = await db().query<Post>(
    `SELECT b.id, b.title, b.body, b.pinned, b.created_at, u.name AS author
       FROM bulletin_posts b LEFT JOIN users u ON u.id = b.author_id
      ORDER BY b.pinned DESC, b.created_at DESC LIMIT 20`
  );
  const isAdmin = user.role === "admin";
  // The first word of their name, so "Sam Staff" is greeted as "Sam". Falls back to the whole name.
  const firstName = user.name.trim().split(/\s+/)[0] || user.name;
  const today = todayLondon();
  const [vanStatus, equipmentForms, reminder, pendingRequests, notifications, hiddenShifts, upcoming, eom, staffList] = await Promise.all([
    monthlyVanStatus(),
    equipmentFormsDue(),
    availabilityReminder(user.id),
    isAdmin ? pendingChangeRequestCount() : Promise.resolve(0),
    unreadNotifications(user.id),
    isAdmin ? hiddenShiftSummary() : Promise.resolve({ count: 0, firstDay: null as string | null }),
    // The next few events from today onwards (the calendar page has the full month and week views).
    db().query<CalendarEvent>(
      `SELECT id, title, type, event_date, start_time, meeting_url, notes FROM events
        WHERE event_date >= $1 ORDER BY event_date, start_time NULLS FIRST, title LIMIT 6`,
      [today]
    ),
    db().query<{ name: string; message: string }>(
      "SELECT name, message FROM employee_of_month WHERE month = date_trunc('month', now() AT TIME ZONE 'Europe/London')::date"
    ),
    isAdmin ? db().query<{ id: string; name: string }>("SELECT id, name FROM users WHERE active ORDER BY lower(name)") : Promise.resolve({ rows: [] as { id: string; name: string }[] }),
  ]);
  const winner = eom.rows[0];

  const box = "flex min-h-64 flex-col gap-3 rounded-lg border border-line bg-surface-raised p-4";
  const head = "flex flex-wrap items-center justify-between gap-2";
  const list = "flex max-h-80 flex-col gap-3 overflow-y-auto";

  return (
    <div className="flex flex-col gap-8">
      <div>
        <p className="text-sm font-semibold text-ink-muted">DASHBOARD</p>
        <h1 className="text-2xl font-semibold">Hello {firstName}</h1>
      </div>

      {/* Admins: shifts saved but still hidden from staff. */}
      {isAdmin && hiddenShifts.count > 0 && (
        <section aria-labelledby="hidden-shifts" className="rounded-lg border border-warn bg-white p-4">
          <h2 id="hidden-shifts" className="font-semibold text-warn">{hiddenShifts.count} {hiddenShifts.count === 1 ? "shift is" : "shifts are"} hidden from staff</h2>
          <p className="mt-1 text-sm">Staff only see shifts after you publish them.</p>
          <Link href={`/shifts?tab=plan&date=${hiddenShifts.firstDay ?? ""}`} className="mt-2 inline-block text-sm text-brand-text underline">Open the planner</Link>
        </section>
      )}

      {/* Availability reminder for the following month (overdue once the 15th has passed). */}
      {reminder && (
        <section aria-labelledby="avail-due" className="rounded-lg border border-warn bg-white p-4">
          <h2 id="avail-due" className="font-semibold text-warn">
            {reminder.overdue ? `Availability for ${reminder.monthLabel} is overdue` : `Enter your availability for ${reminder.monthLabel}`}
          </h2>
          <p className="mt-1 text-sm">{reminder.submittedDays} of {reminder.totalDays} days submitted.</p>
          <Link href={`/availability?tab=submit&month=${reminder.monthStart.slice(0, 7)}`} className="mt-2 inline-block text-sm text-brand-text underline">Enter availability</Link>
        </section>
      )}

      {/* Admins: availability change requests waiting for a decision. */}
      {isAdmin && pendingRequests > 0 && (
        <section aria-labelledby="avail-requests" className="rounded-lg border border-warn bg-white p-4">
          <h2 id="avail-requests" className="font-semibold text-warn">{pendingRequests} availability change {pendingRequests === 1 ? "request is" : "requests are"} waiting</h2>
          <Link href="/availability?tab=requests" className="mt-2 inline-block text-sm text-brand-text underline">Review requests</Link>
        </section>
      )}

      {/* Monthly van-check reminder: shown to everyone until every active van has a check this month. */}
      {vanStatus.due.length > 0 && (
        <section aria-labelledby="van-due" className="rounded-lg border border-warn bg-white p-4">
          <h2 id="van-due" className="font-semibold text-warn">Monthly van checks due for {vanStatus.monthLabel}</h2>
          <p className="mt-1 text-sm">{vanStatus.due.map((v) => v.registration).join(", ")} still {vanStatus.due.length === 1 ? "needs" : "need"} a check this month.</p>
          <Link href="/vans" className="mt-2 inline-block text-sm text-brand-text underline">Go to Van Compliance</Link>
        </section>
      )}

      {/* Monthly equipment-check reminder: the three checks (Hand tools, Lawn mowers, Petrol equipment) each need doing once a month. */}
      {equipmentForms.some((f) => !f.doneThisMonth) && (
        <section aria-labelledby="equipment-due" className="rounded-lg border border-warn bg-white p-4">
          <h2 id="equipment-due" className="font-semibold text-warn">Monthly equipment checks still to do</h2>
          <p className="mt-1 text-sm">
            {equipmentForms.filter((f) => !f.doneThisMonth).map((f) => CATEGORIES[f.form].label).join(", ")} still {equipmentForms.filter((f) => !f.doneThisMonth).length === 1 ? "needs" : "need"} a check this month.
            {equipmentForms.some((f) => f.overdue) && ` Overdue: ${equipmentForms.filter((f) => f.overdue).map((f) => CATEGORIES[f.form].label).join(", ")}.`}
          </p>
          <Link href="/equipment?panel=check#panel" className="mt-2 inline-block text-sm text-brand-text underline">Complete a check</Link>
        </section>
      )}

      {/* The four main boxes: Employee of the Month, Calendar, Team bulletin and Notifications. */}
      <section aria-label="Main boxes" className="grid items-stretch gap-4 md:grid-cols-2">
        <div className={box}>
          <div className={head}>
            <h2 className="text-lg font-semibold">Employee of the Month</h2>
            {isAdmin && (
              <FormDialog label={winner ? "Change" : "Choose employee"} title="Employee of the Month" triggerClassName="btn-sm">
                <form action={setEmployeeOfMonth} className="flex flex-col gap-3">
                  <p className="text-sm text-ink-muted">Everyone sees this on their dashboard for {fmtMonth(today)}.</p>
                  <label className="flex flex-col gap-1 text-sm font-medium">Team member
                    <select name="user" required defaultValue="" className="h-10 rounded border border-line bg-white px-3 font-normal">
                      <option value="" disabled>Choose a team member</option>
                      {staffList.rows.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">Why they were chosen
                    <textarea name="message" rows={3} maxLength={300} className="rounded border border-line bg-white px-3 py-2 font-normal" />
                  </label>
                  <button className="self-start btn-primary">Save</button>
                </form>
              </FormDialog>
            )}
          </div>
          {winner ? (
            <div className="flex flex-1 flex-col justify-center gap-2 text-center">
              <p className="text-sm font-semibold text-ink-muted">{fmtMonth(today)}</p>
              <p className="text-3xl font-semibold leading-tight">{winner.name}</p>
              {winner.message && <p className="whitespace-pre-line text-sm">{winner.message}</p>}
              {isAdmin && (
                <form action={clearEmployeeOfMonth} className="mt-2"><button className="btn-sm">Remove</button></form>
              )}
            </div>
          ) : (
            <p className="flex flex-1 items-center justify-center text-center text-ink-muted">Not chosen yet for {fmtMonth(today)}.</p>
          )}
        </div>

        <div className={box}>
          <div className={head}>
            <h2 className="text-lg font-semibold">Calendar</h2>
            <Link href="/calendar" className="btn-sm">Open calendar</Link>
          </div>
          {upcoming.rows.length === 0 ? (
            <p className="text-ink-muted">No upcoming events.</p>
          ) : (
            <ul className={list}>
              {upcoming.rows.map((e) => (
                <li key={e.id} className="flex flex-col gap-1 border-t border-line pt-2 text-sm first:border-t-0 first:pt-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <EventBadge type={e.type} />
                    <span className="font-medium">{e.title}</span>
                  </div>
                  <p className="text-ink-muted">{e.event_date === today ? "Today" : e.event_date === addDays(today, 1) ? "Tomorrow" : fmtLong(e.event_date)} · {fmtTime(e.start_time)}</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div id="bulletin" className={`${box} scroll-mt-4`}>
          <div className={head}>
            <h2 className="text-lg font-semibold">Team bulletin</h2>
            {isAdmin && (
              <FormDialog label="Post message" title="Post a message" triggerClassName="btn-sm">
                <form action={createPost} className="flex flex-col gap-3">
                  <label className="flex flex-col gap-1 text-sm font-medium">Title
                    <input name="title" required maxLength={120} className="h-10 rounded border border-line bg-white px-3 font-normal" />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">Message
                    <textarea name="body" rows={4} maxLength={2000} className="rounded border border-line bg-white px-3 py-2 font-normal" />
                  </label>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" name="pinned" className="h-5 w-5 accent-brand-text" /> Pin to the top
                  </label>
                  <button className="self-start btn-primary">Post message</button>
                </form>
              </FormDialog>
            )}
          </div>
          {rows.length === 0 ? (
            <p className="text-ink-muted">No messages yet.</p>
          ) : (
            <ul className={list}>
              {rows.map((p) => (
                <li key={p.id} className="flex flex-col gap-1 border-t border-line pt-3 first:border-t-0 first:pt-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {p.pinned && <span className="rounded bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-text">Pinned</span>}
                    <h3 className="font-semibold">{p.title}</h3>
                  </div>
                  {p.body && <p className="whitespace-pre-line text-sm">{p.body}</p>}
                  <p className="text-xs text-ink-muted">
                    {p.author ?? "Admin"} on {new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/London" }).format(p.created_at)}
                  </p>
                  {isAdmin && (
                    <div className="mt-1 flex gap-2">
                      <form action={togglePin.bind(null, p.id)}><button className="btn-sm">{p.pinned ? "Unpin" : "Pin"}<span className="sr-only">: {p.title}</span></button></form>
                      <form action={deletePost.bind(null, p.id)}><button className="btn-sm text-danger">Delete<span className="sr-only">: {p.title}</span></button></form>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div id="notices" className={`${box} ${notifications.length > 0 ? "border-brand bg-brand-soft" : ""}`}>
          <div className={head}>
            <h2 className="text-lg font-semibold">Notifications{notifications.length > 0 ? ` (${notifications.length})` : ""}</h2>
            {notifications.length > 1 && (
              <form action={markAllNotificationsRead}><button className="btn-sm">Mark all as read</button></form>
            )}
          </div>
          {notifications.length === 0 ? (
            <p className="text-ink-muted">No new notifications.</p>
          ) : (
            <ul className={list}>
              {notifications.map((n) => (
                <li key={n.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-2 text-sm first:border-t-0 first:pt-0">
                  <span>{n.message}</span>
                  {n.link && <Link href={n.link} className="text-brand-text underline">View</Link>}
                  <form action={markNotificationRead.bind(null, n.id)}><button className="btn-sm px-2 py-1 text-xs">Mark as read<span className="sr-only">: {n.message}</span></button></form>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section aria-labelledby="metrics" className="grid gap-4 sm:grid-cols-2">
        <h2 id="metrics" className="sr-only">This week</h2>
        {/* Both tiles stay placeholders until the ServiceM8 data source is confirmed. */}
        <div className="rounded-lg border border-dashed border-line bg-surface-raised p-4">
          <p className="text-sm text-ink-muted">Visits scheduled this week (whole team)</p>
          <p className="mt-1 text-lg font-medium">Not connected</p>
          <p className="text-sm text-ink-muted">Waiting for the ServiceM8 data decision.</p>
        </div>
        <div className="rounded-lg border border-dashed border-line bg-surface-raised p-4">
          <p className="text-sm text-ink-muted">Job tickets</p>
          <p className="mt-1 text-lg font-medium">Not connected</p>
          <p className="text-sm text-ink-muted">Waiting for the ServiceM8 data decision.</p>
        </div>
      </section>

    </div>
  );
}
