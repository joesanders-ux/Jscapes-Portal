"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";
import { isPersonType } from "@/lib/accidents-shared";

export type ReportState = { error?: string };

const PAGE = "/accidents";
const text = (fd: FormData, name: string, max: number) => String(fd.get(name) ?? "").trim().replace(/\r\n/g, "\n").slice(0, max);

/** "2026-12-08T14:30" (what the date and time box sends) is valid only if it is a real date and time. */
function validLocal(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return false;
  const d = new Date(`${v}:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 16) === v;
}

/**
 * Any signed-in user can report an accident. Every rule is re-checked here, whatever the browser did.
 * The date and time are what the person typed, in London time. Active admins (other than the reporter) are notified.
 */
export async function submitAccidentReport(_prev: ReportState, fd: FormData): Promise<ReportState> {
  const user = await requireUser();

  const when = String(fd.get("occurred_at") ?? "");
  if (!validLocal(when)) return { error: "Enter the date and time the accident happened." };
  const location = text(fd, "location", 200);
  if (!location) return { error: "Say where it happened." };
  const personName = text(fd, "person_name", 120);
  if (!personName) return { error: "Enter the name of the person involved." };
  const personType = fd.get("person_type");
  if (!isPersonType(personType)) return { error: "Choose who the person involved is." };
  const description = text(fd, "description", 3000);
  if (!description) return { error: "Describe what happened." };

  const injuredAnswer = fd.get("injured");
  if (injuredAnswer !== "yes" && injuredAnswer !== "no") return { error: "Say whether anyone was injured." };
  const injured = injuredAnswer === "yes";
  const injuryDetails = injured ? text(fd, "injury_details", 2000) : "";
  if (injured && !injuryDetails) return { error: "Describe the injury." };
  const treatment = injured ? text(fd, "treatment", 2000) : "";
  const emergency = injured && fd.get("emergency_services") === "on";
  const witnesses = text(fd, "witnesses", 1000);

  const future = await db().query<{ future: boolean }>("SELECT ($1::timestamp AT TIME ZONE 'Europe/London') > now() AS future", [`${when}:00`]);
  if (future.rows[0].future) return { error: "The date and time cannot be in the future." };

  // One statement: the report and the admin notifications are created together, or not at all.
  await db().query(
    `WITH r AS (
       INSERT INTO accident_reports (occurred_at, location, person_name, person_type, description, injured, injury_details, treatment, emergency_services, witnesses, reported_by)
       VALUES ($1::timestamp AT TIME ZONE 'Europe/London', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id
     )
     INSERT INTO notifications (user_id, message, link, ref_id)
     SELECT u.id, $12, '/accidents', r.id FROM users u, r WHERE u.active AND u.role = 'admin' AND u.id <> $11`,
    [`${when}:00`, location, personName, personType, description, injured, injuryDetails, treatment, emergency, witnesses, user.id,
      `${injured ? "Accident with injury" : "Accident"} reported: ${location}`.slice(0, 200)]
  );
  revalidatePath(PAGE);
  revalidatePath("/", "layout");
  redirect(`${PAGE}?done=reported&n=${Date.now()}`);
}

/** Admin only: record that a report has been looked at. The report stays on record, and its notifications are cleared. */
export async function markReviewed(id: string, fd: FormData) {
  const admin = await requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect(`${PAGE}?error=missing`);
  const note = text(fd, "note", 1000);
  const res = await db().query(
    "UPDATE accident_reports SET reviewed_at = now(), reviewed_by = $2, review_note = $3 WHERE id = $1 AND reviewed_at IS NULL",
    [id, admin.id, note]
  );
  await db().query("DELETE FROM notifications WHERE ref_id = $1", [id]);
  revalidatePath(PAGE);
  revalidatePath("/", "layout");
  redirect(res.rowCount ? `${PAGE}?done=reviewed&n=${Date.now()}` : `${PAGE}?error=missing`);
}
