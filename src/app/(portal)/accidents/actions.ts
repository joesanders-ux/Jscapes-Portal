"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";
import { FORM_VERSION, isOutcome, isPersonType, isReportedFor } from "@/lib/accidents-shared";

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

  // Every question is required, so each one is checked here.
  const reportedFor = fd.get("reported_for");
  if (!isReportedFor(reportedFor)) return { error: "Say who you are reporting for." };
  const yesNo = (name: string) => (fd.get(name) === "yes" ? true : fd.get(name) === "no" ? false : null);
  const publicInvolved = yesNo("public_involved");
  if (publicInvolved === null) return { error: "Say whether a customer or member of the public was involved." };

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

  const damaged = yesNo("property_damaged");
  if (damaged === null) return { error: "Say whether any property or items were damaged." };
  const damageDetails = damaged ? text(fd, "damage_details", 2000) : "";
  if (damaged && !damageDetails) return { error: "Explain what was damaged." };

  const outcome = fd.get("outcome");
  if (!isOutcome(outcome)) return { error: "Say whether anyone was injured." };
  const injured = outcome === "injury";
  const injuryDetails = injured ? text(fd, "injury_details", 2000) : "";
  if (injured && !injuryDetails) return { error: "Describe the injury." };
  const treatment = injured ? text(fd, "treatment", 2000) : "";
  if (injured && !treatment) return { error: "Say what first aid or treatment was given (or write None)." };
  const emergencyAnswer = yesNo("emergency_services");
  if (injured && emergencyAnswer === null) return { error: "Say whether emergency services were called." };
  const emergency = injured && emergencyAnswer === true;
  const witnesses = text(fd, "witnesses", 1000);
  if (!witnesses) return { error: "List any witnesses, or write None." };

  const future = await db().query<{ future: boolean }>("SELECT ($1::timestamp AT TIME ZONE 'Europe/London') > now() AS future", [`${when}:00`]);
  if (future.rows[0].future) return { error: "The date and time cannot be in the future." };

  // One statement: the report and the admin notifications are created together, or not at all.
  await db().query(
    `WITH r AS (
       INSERT INTO accident_reports (occurred_at, location, person_name, person_type, description, injured, injury_details, treatment, emergency_services, witnesses, reported_by,
                                     form_version, reported_for, public_involved, property_damaged, damage_details, outcome)
       VALUES ($1::timestamp AT TIME ZONE 'Europe/London', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $13, $14, $15, $16, $17, $18) RETURNING id
     )
     INSERT INTO notifications (user_id, message, link, ref_id)
     SELECT u.id, $12, '/accidents', r.id FROM users u, r WHERE u.active AND u.role = 'admin' AND u.id <> $11`,
    [`${when}:00`, location, personName, personType, description, injured, injuryDetails, treatment, emergency, witnesses, user.id,
      `${injured ? "Accident with injury" : outcome === "damage_only" ? "Accident (damage only)" : "Near miss"} reported by ${user.name}: ${location}`.slice(0, 200),
      FORM_VERSION, reportedFor, publicInvolved, damaged, damageDetails, outcome]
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
