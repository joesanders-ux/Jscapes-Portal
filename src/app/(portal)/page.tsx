import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { monthlyVanStatus } from "@/lib/vans";
import { equipmentFormsDue } from "@/lib/equipment";
import { CATEGORIES } from "@/lib/equipment-shared";
import { availabilityReminder, pendingChangeRequestCount } from "@/lib/availability";
import { hiddenShiftSummary, unreadNotifications } from "@/lib/shifts";
import { markAllNotificationsRead, markNotificationRead } from "@/app/(portal)/notifications/actions";
import { createPost, deletePost, togglePin } from "@/app/actions";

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
  const [vanStatus, equipmentForms, reminder, pendingRequests, notifications, hiddenShifts] = await Promise.all([
    monthlyVanStatus(),
    equipmentFormsDue(),
    availabilityReminder(user.id),
    isAdmin ? pendingChangeRequestCount() : Promise.resolve(0),
    unreadNotifications(user.id),
    isAdmin ? hiddenShiftSummary() : Promise.resolve({ count: 0, firstDay: null as string | null }),
  ]);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <p className="text-sm font-semibold text-ink-muted">DASHBOARD</p>
        <h1 className="text-2xl font-semibold">Hello {firstName}</h1>
      </div>

      {/* In-app notifications (for example, new shifts published). Read ones disappear. */}
      {notifications.length > 0 && (
        <section aria-labelledby="notices" className="rounded-lg border border-brand bg-brand-soft p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="notices" className="font-semibold">Notifications ({notifications.length})</h2>
            {notifications.length > 1 && (
              <form action={markAllNotificationsRead}><button className="rounded border border-line bg-white px-3 py-1.5 text-sm hover:bg-white/60">Mark all as read</button></form>
            )}
          </div>
          <ul className="mt-2 flex flex-col gap-2">
            {notifications.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span>{n.message}</span>
                {n.link && <Link href={n.link} className="text-brand-text underline">View</Link>}
                <form action={markNotificationRead.bind(null, n.id)}><button className="rounded border border-line bg-white px-2 py-1 text-xs hover:bg-white/60">Mark as read<span className="sr-only">: {n.message}</span></button></form>
              </li>
            ))}
          </ul>
        </section>
      )}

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

      <section aria-labelledby="bulletin" className="flex flex-col gap-4">
        <h2 id="bulletin" className="text-xl font-semibold">Team bulletin</h2>

        {isAdmin && (
          <form action={createPost} className="flex flex-col gap-3 rounded-lg border border-line bg-surface-raised p-4">
            <label className="text-sm font-medium" htmlFor="title">Title</label>
            <input id="title" name="title" required maxLength={120} className="rounded border border-line px-3 py-2" />
            <label className="text-sm font-medium" htmlFor="body">Message</label>
            <textarea id="body" name="body" rows={3} maxLength={2000} className="rounded border border-line px-3 py-2" />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="pinned" /> Pin to the top
            </label>
            <button className="self-start rounded bg-brand px-4 py-2 font-medium text-brand-ink hover:bg-brand-dark">Post message</button>
          </form>
        )}

        {rows.length === 0 ? (
          <p className="text-ink-muted">No messages yet.{isAdmin ? " Post one above." : ""}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {rows.map((p) => (
              <li key={p.id} className={`rounded-lg border bg-surface-raised p-4 ${p.pinned ? "border-brand" : "border-line"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  {p.pinned && <span className="rounded bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-text">Pinned</span>}
                  <h3 className="font-semibold">{p.title}</h3>
                </div>
                {p.body && <p className="mt-2 whitespace-pre-line">{p.body}</p>}
                <p className="mt-2 text-xs text-ink-muted">
                  {p.author ?? "Admin"} on {new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/London" }).format(p.created_at)}
                </p>
                {isAdmin && (
                  <div className="mt-3 flex gap-2">
                    <form action={togglePin.bind(null, p.id)}>
                      <button className="rounded border border-line px-3 py-1.5 text-sm hover:bg-brand-soft">{p.pinned ? "Unpin" : "Pin"}</button>
                    </form>
                    <form action={deletePost.bind(null, p.id)}>
                      <button className="rounded border border-line px-3 py-1.5 text-sm text-danger hover:bg-brand-soft">Delete</button>
                    </form>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
