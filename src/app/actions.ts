"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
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

  if (!title || !(EVENT_TYPES as readonly string[]).includes(type) || !isYmd(date)) return;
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

const THIS_QUARTER = "date_trunc('quarter', now() AT TIME ZONE 'Europe/London')::date";

/**
 * Admin: choose (or change) the Team of the Quarter for the current calendar quarter: one or more active people, an
 * optional team name, a reason and a feedback note. Nothing is saved without at least one active person.
 */
export async function setTeamOfQuarter(formData: FormData) {
  const admin = await requireAdmin();
  const ids = Array.from(new Set(formData.getAll("member").map(String).filter(uuid))).slice(0, 40);
  if (ids.length === 0) return;
  const teamName = text(formData, "team_name", 80);
  const message = text(formData, "message", 300);
  const feedback = text(formData, "feedback", 600);
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const members = await client.query<{ id: string; name: string }>("SELECT id, name FROM users WHERE id = ANY($1::uuid[]) AND active ORDER BY lower(name)", [ids]);
    if (members.rows.length === 0) {
      await client.query("ROLLBACK");
      return;
    }
    await client.query(
      `INSERT INTO team_of_quarter (quarter, team_name, message, feedback, set_by) VALUES (${THIS_QUARTER}, $1, $2, $3, $4)
       ON CONFLICT (quarter) DO UPDATE SET team_name = EXCLUDED.team_name, message = EXCLUDED.message, feedback = EXCLUDED.feedback, set_by = EXCLUDED.set_by, set_at = now()`,
      [teamName, message, feedback, admin.id]
    );
    await client.query(`DELETE FROM team_of_quarter_members WHERE quarter = ${THIS_QUARTER}`);
    await client.query(
      `INSERT INTO team_of_quarter_members (quarter, position, user_id, name)
       SELECT ${THIS_QUARTER}, (row_number() OVER (ORDER BY lower(m.name)))::int, m.id, m.name FROM unnest($1::uuid[], $2::text[]) AS m(id, name)`,
      [members.rows.map((m) => m.id), members.rows.map((m) => m.name)]
    );
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  revalidatePath("/", "layout");
}

/** Admin: take this quarter's Team of the Quarter off the dashboard. */
export async function clearTeamOfQuarter() {
  await requireAdmin();
  await db().query(`DELETE FROM team_of_quarter WHERE quarter = ${THIS_QUARTER}`);
  revalidatePath("/");
}
