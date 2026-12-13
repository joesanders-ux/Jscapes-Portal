"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";
import { EVENT_TYPES, type EventType } from "@/lib/events";
import { isYmd } from "@/lib/dates";

const text = (fd: FormData, key: string, max: number) => String(fd.get(key) ?? "").trim().slice(0, max);
const uuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

// Every action re-checks the user on the server. Hiding a button is not security.

export async function createPost(formData: FormData) {
  const admin = await requireAdmin();
  const title = text(formData, "title", 120);
  const body = text(formData, "body", 2000);
  if (!title) return;
  // One statement: the post and a notification for everyone else who is active, so neither can happen without the other.
  // ref_id is the post, so the notifications can be removed again if the post is deleted.
  await db().query(
    `WITH p AS (INSERT INTO bulletin_posts (title, body, pinned, author_id) VALUES ($1, $2, $3, $4) RETURNING id)
     INSERT INTO notifications (user_id, message, link, ref_id)
     SELECT u.id, $5, '/#bulletin', p.id FROM users u, p WHERE u.active AND u.id <> $4`,
    [title, body, formData.get("pinned") === "on", admin.id, `New team bulletin: ${title}`]
  );
  revalidatePath("/");
}

export async function togglePin(id: string) {
  await requireAdmin();
  if (!uuid(id)) return;
  await db().query("UPDATE bulletin_posts SET pinned = NOT pinned WHERE id = $1", [id]);
  revalidatePath("/");
}

export async function deletePost(id: string) {
  await requireAdmin();
  if (!uuid(id)) return;
  await db().query("DELETE FROM bulletin_posts WHERE id = $1", [id]);
  // A notification about a post that no longer exists would lead nowhere.
  await db().query("DELETE FROM notifications WHERE ref_id = $1", [id]);
  revalidatePath("/", "layout");
}

export async function createEvent(formData: FormData) {
  const admin = await requireAdmin();
  const title = text(formData, "title", 120);
  const type = text(formData, "type", 20) as EventType;
  const date = text(formData, "date", 10);
  const time = text(formData, "time", 5);
  const url = text(formData, "meeting_url", 500);
  const notes = text(formData, "notes", 2000);

  if (!title || !EVENT_TYPES.includes(type) || !isYmd(date)) return;
  if (time && !/^\d{2}:\d{2}$/.test(time)) return;
  if (url && !/^https?:\/\//i.test(url)) return; // links must be http(s)

  await db().query(
    "INSERT INTO events (title, type, event_date, start_time, meeting_url, notes, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [title, type, date, time || null, url || null, notes, admin.id]
  );
  revalidatePath("/calendar");
  revalidatePath("/");
}

export async function deleteEvent(id: string) {
  await requireAdmin();
  if (!uuid(id)) return;
  await db().query("DELETE FROM events WHERE id = $1", [id]);
  revalidatePath("/calendar");
}

/** Admin: choose (or change) the Employee of the Month for the current calendar month. Only an active account can be chosen. */
export async function setEmployeeOfMonth(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("user") ?? "");
  if (!uuid(id)) return;
  const message = text(formData, "message", 300);
  const feedback = text(formData, "feedback", 600);
  await db().query(
    `INSERT INTO employee_of_month (month, user_id, name, message, feedback, set_by)
     SELECT date_trunc('month', now() AT TIME ZONE 'Europe/London')::date, u.id, u.name, $2, $3, $4 FROM users u WHERE u.id = $1 AND u.active
     ON CONFLICT (month) DO UPDATE
       SET user_id = EXCLUDED.user_id, name = EXCLUDED.name, message = EXCLUDED.message, feedback = EXCLUDED.feedback, set_by = EXCLUDED.set_by, set_at = now()`,
    [id, message, feedback, admin.id]
  );
  // Voting is closed now, so the "someone voted" notifications are cleared.
  await db().query("UPDATE notifications SET read_at = now() WHERE link = '/#employee-of-month' AND read_at IS NULL");
  revalidatePath("/", "layout");
}

/** Admin: take this month's Employee of the Month off the dashboard. */
export async function clearEmployeeOfMonth() {
  await requireAdmin();
  await db().query("DELETE FROM employee_of_month WHERE month = date_trunc('month', now() AT TIME ZONE 'Europe/London')::date");
  revalidatePath("/");
}

const THIS_MONTH = "date_trunc('month', now() AT TIME ZONE 'Europe/London')::date";

/**
 * Anyone signed in: vote for who should be Employee of the Month (one vote a month, changeable). The rules are checked
 * here: the person voted for must be an active colleague, not yourself, and voting closes once a winner is chosen.
 */
export async function castVote(formData: FormData) {
  const user = await requireUser();
  const nominee = String(formData.get("nominee") ?? "");
  if (!uuid(nominee) || nominee === user.id) return;
  const reason = text(formData, "reason", 300);
  // One statement: the vote and the admins' notification are saved together. A changed vote replaces the voter's earlier
  // notification (ref_id is the voter) so changing your mind does not pile up notifications. Nothing is sent when the
  // vote is refused (not an active colleague, or the winner is already chosen).
  await db().query(
    `WITH v AS (
       INSERT INTO employee_of_month_votes (month, voter_id, nominee_id, reason)
       SELECT ${THIS_MONTH}, $1, u.id, $3 FROM users u
        WHERE u.id = $2 AND u.active AND NOT EXISTS (SELECT 1 FROM employee_of_month WHERE month = ${THIS_MONTH})
       ON CONFLICT (month, voter_id) DO UPDATE SET nominee_id = EXCLUDED.nominee_id, reason = EXCLUDED.reason, voted_at = now()
       RETURNING nominee_id
     ), gone AS (
       DELETE FROM notifications WHERE ref_id = $1 AND link = '/#employee-of-month' AND EXISTS (SELECT 1 FROM v)
     )
     INSERT INTO notifications (user_id, message, link, ref_id, needs_action)
     SELECT a.id, left($4 || ' voted for ' || n.name || ' for Employee of the Month', 200), '/#employee-of-month', $1, true
       FROM v JOIN users n ON n.id = v.nominee_id, users a
      WHERE a.active AND a.role = 'admin' AND a.id <> $1`,
    [user.id, nominee, reason, user.name]
  );
  revalidatePath("/", "layout");
}

/** Anyone signed in: take back their own vote for this month. */
export async function withdrawVote() {
  const user = await requireUser();
  await db().query(`DELETE FROM employee_of_month_votes WHERE month = ${THIS_MONTH} AND voter_id = $1`, [user.id]);
  await db().query("DELETE FROM notifications WHERE ref_id = $1 AND link = '/#employee-of-month'", [user.id]);
  revalidatePath("/", "layout");
}
