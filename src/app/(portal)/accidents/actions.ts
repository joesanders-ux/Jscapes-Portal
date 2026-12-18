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
     INSERT INTO notifications (user_id, message, link, ref_id, needs_action)
     SELECT u.id, $12, '/accidents', r.id, true FROM users u, r WHERE u.active AND u.role = 'admin' AND u.id <> $11`,
    [`${when}:00`, location, personName, personType, description, injured, injuryDetails, treatment, emergency, witnesses, user.id,
      `${injured ? "Accident with injury" : outcome === "damage_only" ? "Accident (damage only)" : "Near miss"} reported by ${user.name}: ${location}`.slice(0, 200),
      FORM_VERSION, reportedFor, publicInvolved, damaged, damageDetails, outcome]
  );
  revalidatePath(PAGE);
  revalidatePath("/", "layout");
  redirect(`${PAGE}?done=reported&n=${Date.now()}`);
}

export type ReviewState = { error?: string };

const PNG = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;
/** A drawn signature: a PNG sent as a data URL, and not huge. (The signature box sends nothing until something is drawn in it.) */
const validSignature = (v: unknown): v is string => typeof v === "string" && v.length > 100 && v.length <= 200_000 && PNG.test(v);

/**
 * Admin only: complete the Accidents and reporting review for a report. Everything is required, including a drawn
 * signature for the reviewer and for each person involved. The review, its signatures, the report's "reviewed" mark and
 * the clearing of the admins' notifications all happen together or not at all.
 */
export async function submitReview(reportId: string, _prev: ReviewState, fd: FormData): Promise<ReviewState> {
  const admin = await requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(reportId)) return { error: "That report no longer exists." };

  const when = String(fd.get("reviewed_at") ?? "");
  if (!validLocal(when)) return { error: "Enter the date and time of the review." };
  const reviewer = text(fd, "reviewer_name", 120);
  if (!reviewer) return { error: "Enter the reviewer's name." };
  const discussion = text(fd, "discussion", 5000);
  if (!discussion) return { error: "Write up the recorded discussion." };
  const nextSteps = text(fd, "next_steps", 3000);
  if (!nextSteps) return { error: "Enter the next steps (write None if there are none)." };
  const actions = text(fd, "actions_required", 3000);
  if (!actions) return { error: "Enter the actions required (write None if there are none)." };

  const names = fd.getAll("signer_name").map((n) => String(n).trim().slice(0, 120));
  const sigs = fd.getAll("signer_signature");
  if (names.length === 0 || names.length > 6 || names.length !== sigs.length) return { error: "Add at least one person involved, with their signature." };
  if (names.some((n) => !n)) return { error: "Enter the name of each person who signs." };
  if (!sigs.every(validSignature)) return { error: "Each person involved needs to sign in their box." };
  const reviewerSig = fd.get("reviewer_signature");
  if (!validSignature(reviewerSig)) return { error: "The reviewer needs to sign in the reviewer signature box." };

  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const rep = await client.query<{ occurred_at: Date; reviewed_at: Date | null }>("SELECT occurred_at, reviewed_at FROM accident_reports WHERE id = $1 FOR UPDATE", [reportId]);
    if (!rep.rows[0]) { await client.query("ROLLBACK"); return { error: "That report no longer exists." }; }
    if (rep.rows[0].reviewed_at) { await client.query("ROLLBACK"); return { error: "That report has already been reviewed." }; }
    const chk = await client.query<{ future: boolean; early: boolean }>(
      "SELECT ($1::timestamp AT TIME ZONE 'Europe/London') > now() AS future, ($1::timestamp AT TIME ZONE 'Europe/London') < $2::timestamptz AS early",
      [`${when}:00`, rep.rows[0].occurred_at]
    );
    if (chk.rows[0].future) { await client.query("ROLLBACK"); return { error: "The review date and time cannot be in the future." }; }
    if (chk.rows[0].early) { await client.query("ROLLBACK"); return { error: "The review cannot be dated before the accident happened." }; }

    const rv = await client.query<{ id: string }>(
      `INSERT INTO accident_reviews (report_id, reviewed_at, reviewer_name, discussion, next_steps, actions_required, reviewer_signature, reviewed_by)
       VALUES ($1, $2::timestamp AT TIME ZONE 'Europe/London', $3, $4, $5, $6, $7, $8) RETURNING id`,
      [reportId, `${when}:00`, reviewer, discussion, nextSteps, actions, reviewerSig, admin.id]
    );
    for (let i = 0; i < names.length; i++) {
      await client.query("INSERT INTO accident_review_signatures (review_id, position, name, signature) VALUES ($1, $2, $3, $4)", [rv.rows[0].id, i, names[i], sigs[i]]);
    }
    await client.query("UPDATE accident_reports SET reviewed_at = now(), reviewed_by = $2 WHERE id = $1", [reportId, admin.id]);
    await client.query("UPDATE notifications SET read_at = now() WHERE ref_id = $1 AND read_at IS NULL", [reportId]); // completed: they show a tick
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  revalidatePath(PAGE);
  revalidatePath("/", "layout");
  redirect(`${PAGE}?done=reviewed&n=${Date.now()}`);
}

/**
 * Admin only: permanently delete one accident report, with its review, the signatures and any notifications about it.
 * This exists for test entries and mistakes. It cannot be undone, so the page asks for confirmation first.
 */
export async function deleteAccidentReport(reportId: string) {
  await requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(reportId)) redirect(`${PAGE}`);
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM notifications WHERE ref_id = $1", [reportId]);
    await client.query("DELETE FROM accident_reports WHERE id = $1", [reportId]); // the review and its signatures go with it
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  revalidatePath("/", "layout");
  redirect(`${PAGE}?done=deleted`);
}
