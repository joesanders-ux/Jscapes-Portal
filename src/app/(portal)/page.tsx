import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { monthlyVanStatus } from "@/lib/vans";
import { equipmentFormsDue } from "@/lib/equipment";
import { CATEGORIES } from "@/lib/equipment-shared";
import { availabilityReminder, pendingChangeRequestCount } from "@/lib/availability";
import { hiddenShiftSummary, unreadNotifications } from "@/lib/shifts";
import { openNotification } from "@/app/(portal)/notifications/actions";
import { CompletedTick } from "@/components/NotificationMenu";
import { castVote, clearEmployeeOfMonth, createPost, deletePost, setEmployeeOfMonth, togglePin, withdrawVote } from "@/app/actions";
import { EventBadge } from "@/components/EventBadge";
import { FormDialog } from "@/components/FormDialog";
import { EVENT_META, EVENT_TYPES, fmtTime, type CalendarEvent } from "@/lib/events";
import { addDays, addMonths, fmtDayNum, fmtLong, fmtMonth, fmtWeekday, monthGridDays, startOfMonth, startOfWeek, todayLondon } from "@/lib/dates";

type Post = { id: string; title: string; body: string; pinned: boolean; created_at: Date; author: string | null };

export default async function DashboardPage({ searchParams }: { searchParams: { cal?: string } }) {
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
  // The Calendar box shows the current month unless ?cal=YYYY-MM asks for another (the Previous / Next links).
  const calParam = /^(20\d\d)-(0[1-9]|1[0-2])$/.test(searchParams.cal ?? "") ? `${searchParams.cal}-01` : startOfMonth(today);
  const viewMonth = calParam.slice(0, 7);
  const isCurrentMonth = viewMonth === today.slice(0, 7);
  const monthDays = monthGridDays(calParam);
  const [vanStatus, equipmentForms, reminder, pendingRequests, notifications, hiddenShifts, upcoming, eom, staffList] = await Promise.all([
    monthlyVanStatus(),
    equipmentFormsDue(),
    availabilityReminder(user.id),
    isAdmin ? pendingChangeRequestCount() : Promise.resolve(0),
    unreadNotifications(user.id),
    isAdmin ? hiddenShiftSummary() : Promise.resolve({ count: 0, firstDay: null as string | null }),
    // Every event in the month grid shown in the Calendar box (this month, plus the edge days of the first and last weeks).
    db().query<CalendarEvent>(
      `SELECT id, title, type, event_date, start_time, meeting_url, notes FROM events
        WHERE event_date BETWEEN $1 AND $2 ORDER BY event_date, start_time NULLS FIRST, title`,
      [monthDays[0], monthDays[monthDays.length - 1]]
    ),
    db().query<{ name: string; message: string; feedback: string; user_id: string | null }>(
      "SELECT name, message, feedback, user_id FROM employee_of_month WHERE month = date_trunc('month', now() AT TIME ZONE 'Europe/London')::date"
    ),
    isAdmin ? db().query<{ id: string; name: string }>("SELECT id, name FROM users WHERE active ORDER BY lower(name)") : Promise.resolve({ rows: [] as { id: string; name: string }[] }),
  ]);
  const winner = eom.rows[0];
  // Votes: everyone can see their own vote. Only administrators are sent anyone else's.
  const thisMonth = "date_trunc('month', now() AT TIME ZONE 'Europe/London')::date";
  const [myVote, colleagues, allVotes] = await Promise.all([
    db().query<{ nominee_id: string; name: string; reason: string }>(
      `SELECT v.nominee_id, u.name, v.reason FROM employee_of_month_votes v JOIN users u ON u.id = v.nominee_id WHERE v.month = ${thisMonth} AND v.voter_id = $1`,
      [user.id]
    ),
    db().query<{ id: string; name: string }>("SELECT id, name FROM users WHERE active AND id <> $1 ORDER BY lower(name)", [user.id]),
    isAdmin
      ? db().query<{ nominee: string; voter: string; reason: string }>(
          `SELECT n.name AS nominee, vt.name AS voter, v.reason FROM employee_of_month_votes v
             JOIN users n ON n.id = v.nominee_id JOIN users vt ON vt.id = v.voter_id
            WHERE v.month = ${thisMonth} ORDER BY lower(n.name), lower(vt.name)`
        )
      : Promise.resolve({ rows: [] as { nominee: string; voter: string; reason: string }[] }),
  ]);
  // Enquiries received (the same figures as the Manager Dashboard): this week so far, and this month so far.
  const weekStart = startOfWeek(today);
  const enq = (await db().query<{ week: number | null; month: number | null; recorded: number }>(
    `SELECT sum(count) FILTER (WHERE day >= $1)::int AS week, sum(count)::int AS month, count(*)::int AS recorded
       FROM manager_metric_days WHERE metric = 'enquiries' AND day BETWEEN $2 AND $3`,
    [weekStart, startOfMonth(today), today]
  )).rows[0];
  const mine = myVote.rows[0];
  const tally = new Map<string, { voter: string; reason: string }[]>();
  for (const v of allVotes.rows) tally.set(v.nominee, [...(tally.get(v.nominee) ?? []), { voter: v.voter, reason: v.reason }]);
  const ranked = [...tally.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "en-GB"));
  const eventsByDay = new Map<string, CalendarEvent[]>();
  for (const e of upcoming.rows) eventsByDay.set(e.event_date, [...(eventsByDay.get(e.event_date) ?? []), e]);
  // Coming up: the rest of this month; or, when looking at another month, that month's events.
  const comingUp = upcoming.rows.filter((e) => e.event_date.slice(0, 7) === viewMonth && (!isCurrentMonth || e.event_date >= today)).slice(0, isCurrentMonth ? 4 : 6);

  // To do items (they used to be banners across the top). Each is a line of text with one link, shown in the Notifications box.
  type Todo = { id: string; text: string; href: string; action: string };
  const todos: Todo[] = [];
  if (isAdmin && hiddenShifts.count > 0) {
    todos.push({ id: "hidden-shifts", text: `${hiddenShifts.count} ${hiddenShifts.count === 1 ? "shift is" : "shifts are"} hidden from staff. Staff only see shifts after you publish them.`, href: `/shifts?tab=plan&date=${hiddenShifts.firstDay ?? ""}`, action: "Open the planner" });
  }
  if (reminder) {
    todos.push({ id: "availability", text: `${reminder.overdue ? `Availability for ${reminder.monthLabel} is overdue.` : `Enter your availability for ${reminder.monthLabel}.`} ${reminder.submittedDays} of ${reminder.totalDays} days submitted.`, href: `/availability?tab=submit&month=${reminder.monthStart.slice(0, 7)}`, action: "Enter availability" });
  }
  if (isAdmin && pendingRequests > 0) {
    todos.push({ id: "availability-requests", text: `${pendingRequests} availability change ${pendingRequests === 1 ? "request is" : "requests are"} waiting.`, href: "/availability?tab=requests", action: "Review requests" });
  }
  if (vanStatus.due.length > 0) {
    todos.push({ id: "vans", text: `Monthly van checks due for ${vanStatus.monthLabel}: ${vanStatus.due.map((v) => v.registration).join(", ")} still ${vanStatus.due.length === 1 ? "needs" : "need"} a check.`, href: "/vans", action: "Go to Van Compliance" });
  }
  const formsToDo = equipmentForms.filter((f) => !f.doneThisMonth);
  if (formsToDo.length > 0) {
    const overdueForms = equipmentForms.filter((f) => f.overdue);
    todos.push({
      id: "equipment",
      text: `Monthly equipment checks still to do: ${formsToDo.map((f) => CATEGORIES[f.form].label).join(", ")}.${overdueForms.length > 0 ? ` Overdue: ${overdueForms.map((f) => CATEGORIES[f.form].label).join(", ")}.` : ""}`,
      href: "/equipment?panel=check#panel",
      action: "Complete a check",
    });
  }
  const openNotes = notifications.filter((n) => !n.completed);
  const doneNotes = notifications.filter((n) => n.completed);
  const attention = todos.length + openNotes.length;

  const box = "flex min-h-64 flex-col gap-3 rounded-lg border border-line bg-surface-raised p-4";
  const head = "flex flex-wrap items-center justify-between gap-2";
  const list = "flex max-h-80 flex-col gap-3 overflow-y-auto";

  return (
    <div className="flex flex-col gap-8">
      <div>
        <p className="text-sm font-semibold text-ink-muted">DASHBOARD</p>
        <h1 className="text-2xl font-semibold">Hello {firstName}</h1>
      </div>

      {/* The four main boxes: Employee of the Month, Calendar, Team bulletin and Notifications. */}
      <section aria-label="Main boxes" className="grid items-stretch gap-4 md:grid-cols-2">
        <div id="employee-of-month" className={`${box} scroll-mt-4`}>
          <div className={head}>
            <h2 className="text-lg font-semibold">Employee of the Month</h2>
            {isAdmin && (
              <FormDialog label={winner ? "Change" : "Choose employee"} title="Employee of the Month" triggerClassName="btn-sm">
                <form action={setEmployeeOfMonth} className="flex flex-col gap-3">
                  <p className="text-sm text-ink-muted">Everyone sees this on their dashboard for {fmtMonth(today)}.</p>
                  <label className="flex flex-col gap-1 text-sm font-medium">Team member
                    <select name="user" required defaultValue={winner?.user_id ?? ""} className="h-10 rounded border border-line bg-white px-3 font-normal">
                      <option value="" disabled>Choose a team member</option>
                      {staffList.rows.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">Why they were chosen
                    <textarea name="message" rows={2} maxLength={300} defaultValue={winner?.message ?? ""} className="rounded border border-line bg-white px-3 py-2 font-normal" />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">Feedback for them (everyone can read it)
                    <textarea name="feedback" rows={4} maxLength={600} defaultValue={winner?.feedback ?? ""} placeholder="A few words of thanks or feedback" className="rounded border border-line bg-white px-3 py-2 font-normal" />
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
              {winner.feedback && (
                <figure className="mx-auto mt-1 max-h-32 w-full overflow-y-auto rounded border border-line bg-brand-soft p-3 text-left">
                  <figcaption className="text-xs font-semibold text-ink-muted">Feedback for {winner.name}</figcaption>
                  <blockquote className="mt-1 whitespace-pre-line text-sm">{winner.feedback}</blockquote>
                </figure>
              )}
              {isAdmin && (
                <form action={clearEmployeeOfMonth} className="mt-2"><button className="btn-sm">Remove</button></form>
              )}
            </div>
          ) : (
            <p className="flex flex-1 items-center justify-center text-center text-ink-muted">Not chosen yet for {fmtMonth(today)}.</p>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2 border-t border-line pt-3">
            {!winner && (
              <FormDialog label={mine ? "Change my vote" : "Vote"} title={`Vote for Employee of the Month (${fmtMonth(today)})`} triggerClassName="btn-sm">
                <form action={castVote} className="flex flex-col gap-3">
                  <p className="text-sm text-ink-muted">Who do you think should be Employee of the Month? Only administrators can see the votes. You can change your vote until a winner is chosen.</p>
                  <label className="flex flex-col gap-1 text-sm font-medium">Team member
                    <select name="nominee" required defaultValue={mine?.nominee_id ?? ""} className="h-10 rounded border border-line bg-white px-3 font-normal">
                      <option value="" disabled>Choose a team member</option>
                      {colleagues.rows.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">Why (optional)
                    <textarea name="reason" rows={3} maxLength={300} defaultValue={mine?.reason ?? ""} className="rounded border border-line bg-white px-3 py-2 font-normal" />
                  </label>
                  <button className="self-start btn-primary">Save my vote</button>
                </form>
              </FormDialog>
            )}
            {mine && !winner && (
              <>
                <span className="text-sm text-ink-muted">You voted for {mine.name}.</span>
                <form action={withdrawVote}><button className="btn-sm">Withdraw vote</button></form>
              </>
            )}
            {winner && <span className="text-sm text-ink-muted">Voting is closed for {fmtMonth(today)}.</span>}
            {isAdmin && (
              <FormDialog label={`Votes (${allVotes.rows.length})`} title={`Votes for ${fmtMonth(today)}`} triggerClassName="btn-sm">
                {ranked.length === 0 ? (
                  <p className="text-sm text-ink-muted">No votes yet this month.</p>
                ) : (
                  <ol className="flex flex-col gap-4">
                    {ranked.map(([nominee, list]) => (
                      <li key={nominee}>
                        <p className="font-semibold">{nominee} <span className="font-normal text-ink-muted">({list.length} {list.length === 1 ? "vote" : "votes"})</span></p>
                        <ul className="mt-1 flex flex-col gap-1 text-sm">
                          {list.map((v) => <li key={v.voter}><span className="font-medium">{v.voter}</span>{v.reason ? `: ${v.reason}` : ""}</li>)}
                        </ul>
                      </li>
                    ))}
                  </ol>
                )}
              </FormDialog>
            )}
          </div>
        </div>

        <div id="calendar" className={`${box} scroll-mt-4`}>
          <div className={head}>
            <h2 className="text-lg font-semibold">Calendar</h2>
            <nav aria-label="Choose a month" className="flex items-center gap-2">
              <Link href={`/?cal=${addMonths(calParam, -1).slice(0, 7)}#calendar`} scroll={false} className="btn-sm h-8 w-8 p-0">
                <span aria-hidden="true">‹</span><span className="sr-only">Previous month</span>
              </Link>
              <span className="min-w-[8.5rem] text-center text-sm font-semibold" aria-live="polite">{fmtMonth(calParam)}</span>
              <Link href={`/?cal=${addMonths(calParam, 1).slice(0, 7)}#calendar`} scroll={false} className="btn-sm h-8 w-8 p-0">
                <span aria-hidden="true">›</span><span className="sr-only">Next month</span>
              </Link>
              {!isCurrentMonth && <Link href="/#calendar" scroll={false} className="btn-sm">This month</Link>}
            </nav>
          </div>
          <div role="group" aria-label={`Calendar for ${fmtMonth(calParam)}`} className="overflow-hidden rounded border border-line">
            <div className="grid grid-cols-7 border-b border-line bg-brand-soft text-center text-xs font-semibold">
              {monthDays.slice(0, 7).map((d) => <div key={d} className="py-1">{fmtWeekday(d)}</div>)}
            </div>
            <div className="grid grid-cols-7">
              {monthDays.map((d) => {
                const inMonth = d.slice(0, 7) === viewMonth;
                const evs = eventsByDay.get(d) ?? [];
                return (
                  <div key={d} className={`min-h-11 border-b border-r border-line p-1 text-xs ${inMonth ? "" : "bg-surface text-ink-muted"} ${d === today ? "ring-2 ring-inset ring-brand" : ""}`}>
                    <div className={d === today ? "font-bold" : "font-medium"}>{fmtDayNum(d)}{d === today && <span className="sr-only"> (today)</span>}</div>
                    {inMonth && evs.length > 0 && (
                      <div className="flex flex-wrap gap-x-0.5">
                        {evs.map((e) => (
                          <span key={e.id} className={`${EVENT_META[e.type].text} leading-none`} title={`${EVENT_META[e.type].label}: ${e.title}`}>
                            <span aria-hidden="true">{EVENT_META[e.type].symbol}</span>
                            <span className="sr-only">{EVENT_META[e.type].label}: {e.title}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-label="Event types">
            {EVENT_TYPES.map((t) => <li key={t}><EventBadge type={t} /></li>)}
          </ul>
          {comingUp.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm">
              {comingUp.map((e) => (
                <li key={e.id}>
                  <span aria-hidden="true" className={EVENT_META[e.type].text}>{EVENT_META[e.type].symbol}</span>{" "}
                  <span className="font-medium">{e.title}</span>
                  <span className="text-ink-muted"> · {e.event_date === today ? "Today" : e.event_date === addDays(today, 1) ? "Tomorrow" : fmtLong(e.event_date)} · {fmtTime(e.start_time)}</span>
                </li>
              ))}
            </ul>
          )}
          {isAdmin && <Link href="/calendar" className="btn-sm self-start">Add or manage events</Link>}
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

        <div id="notices" className={`${box} ${attention > 0 ? "border-brand bg-brand-soft" : ""}`}>
          <div className={head}>
            <h2 className="text-lg font-semibold">Notifications{attention > 0 ? ` (${attention})` : ""}</h2>
          </div>
          {attention === 0 && doneNotes.length === 0 ? (
            <p className="text-ink-muted">Nothing to do and no new notifications.</p>
          ) : (
            <div className="flex max-h-80 flex-col gap-4 overflow-y-auto">
              {todos.length > 0 && (
                <div>
                  <h3 className="mb-2 text-sm font-semibold">To do ({todos.length})</h3>
                  <ul className="flex flex-col gap-3">
                    {todos.map((t) => (
                      <li key={t.id} className="flex flex-col items-start gap-1 border-t border-line pt-2 text-sm first:border-t-0 first:pt-0">
                        <span>{t.text}</span>
                        <Link href={t.href} className="text-brand-text underline">{t.action}</Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {openNotes.length > 0 && (
                <div>
                  <h3 className="mb-2 text-sm font-semibold">New ({openNotes.length})</h3>
                  <ul className="flex flex-col gap-3">
                    {openNotes.map((n) => (
                      <li key={n.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-2 text-sm first:border-t-0 first:pt-0">
                        <span>{n.message}</span>
                        {/* There is no "mark as read": opening an ordinary notification completes it; one about a task completes when the task is done. */}
                        {n.link && <form action={openNotification.bind(null, n.id)}><button className="text-brand-text underline">View<span className="sr-only">: {n.message}</span></button></form>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {doneNotes.length > 0 && (
                <div>
                  <h3 className="mb-2 text-sm font-semibold">Completed ({doneNotes.length})</h3>
                  <ul className="flex flex-col gap-3">
                    {doneNotes.map((n) => (
                      <li key={n.id} className="flex items-start gap-2 border-t border-line pt-2 text-sm text-ink-muted first:border-t-0 first:pt-0">
                        <CompletedTick />
                        <span>{n.message} <span className="text-xs">(Completed)</span></span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="metrics" className="grid gap-4 sm:grid-cols-2">
        <h2 id="metrics" className="sr-only">This week</h2>
        {/* The visits tile stays a placeholder until the ServiceM8 data source is confirmed. */}
        <div className="rounded-lg border border-dashed border-line bg-surface-raised p-4">
          <p className="text-sm text-ink-muted">Visits scheduled this week (whole team)</p>
          <p className="mt-1 text-lg font-medium">Not connected</p>
          <p className="text-sm text-ink-muted">Waiting for the ServiceM8 data decision.</p>
        </div>
        <div className="rounded-lg border border-line bg-surface-raised p-4">
          <p className="text-sm text-ink-muted">Enquiries received this week</p>
          <p className="mt-1 text-3xl font-semibold leading-none">{enq.recorded > 0 ? (enq.week ?? 0) : "–"}</p>
          <p className="mt-1 text-sm text-ink-muted">
            {enq.recorded > 0 ? `${enq.month ?? 0} so far in ${fmtMonth(today)}` : "Nothing recorded yet this month."}
          </p>
        </div>
      </section>

    </div>
  );
}
