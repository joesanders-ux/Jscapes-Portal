"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";

// Only ever touches the signed-in person's own notifications. There is no "mark as read": a notification about
// something to do (needs_action) is completed when that thing is done; any other is completed by opening it.

/** Opening an ordinary notification completes it. One about something to do is left open. */
export async function markNotificationRead(id: string) {
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  await db().query("UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2 AND read_at IS NULL AND NOT needs_action", [id, user.id]);
  revalidatePath("/", "layout");
}

/** The "View" link on the dashboard: complete it if it is an ordinary notification, then go where it points. */
export async function openNotification(id: string) {
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/");
  const r = await db().query<{ link: string | null }>(
    `WITH n AS (SELECT id, link, needs_action FROM notifications WHERE id = $1 AND user_id = $2),
          u AS (UPDATE notifications SET read_at = now() WHERE id IN (SELECT id FROM n WHERE NOT needs_action) AND read_at IS NULL)
     SELECT link FROM n`,
    [id, user.id]
  );
  revalidatePath("/", "layout");
  const link = r.rows[0]?.link;
  redirect(link && link.startsWith("/") && !link.startsWith("//") ? link : "/");
}
