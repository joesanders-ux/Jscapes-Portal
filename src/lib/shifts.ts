import "server-only";
import { db } from "./db";
import { todayLondon } from "./dates";

/** Hidden shifts from today on: the admin's "remember to publish" reminder. `firstDay` is where to look first. */
export async function hiddenShiftSummary(): Promise<{ count: number; firstDay: string | null }> {
  const { rows } = await db().query<{ count: number; first_day: string | null }>(
    "SELECT count(*)::int AS count, min(day) AS first_day FROM shifts WHERE published_at IS NULL AND day >= $1::date",
    [todayLondon()]
  );
  return { count: rows[0].count, firstDay: rows[0].first_day };
}

export type Notification = { id: string; message: string; link: string | null; created_at: Date; completed: boolean };

/**
 * What the person sees in their notifications: everything still open (newest first), then anything completed in the
 * last 24 hours, which is shown with a green tick. Completed means the thing it was about is done (see migration 0035).
 */
export async function unreadNotifications(userId: string): Promise<Notification[]> {
  const { rows } = await db().query<Notification>(
    `SELECT id, message, link, created_at, (read_at IS NOT NULL) AS completed FROM notifications
      WHERE user_id = $1 AND (read_at IS NULL OR read_at > now() - interval '24 hours')
      ORDER BY (read_at IS NOT NULL), created_at DESC LIMIT 20`,
    [userId]
  );
  return rows;
}

/** How many open notifications someone has: the number on the bell. */
export async function unreadNotificationCount(userId: string): Promise<number> {
  const { rows } = await db().query<{ n: number }>("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL", [userId]);
  return rows[0].n;
}
