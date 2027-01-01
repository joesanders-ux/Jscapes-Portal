"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";
import { randomUUID } from "node:crypto";
import { CHECK_ITEMS, MAX_VAN_PHOTOS, isCondition } from "@/lib/vans-shared";
import { processImage, type ProcessedImage } from "@/lib/job-images";
import { MAX_IMAGE_BYTES, MAX_UPLOAD_BYTES } from "@/lib/job-images-shared";
import { deleteFile, saveFile, storageConfigured } from "@/lib/storage";
import { isDateKind, isValidDate } from "@/lib/van-dates-shared";
import { sendVanDateReminders } from "@/lib/vans";

export type CheckState = { error?: string };

const uuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);
const VEHICLES = "/vans";

/** Any signed-in user can submit a check. Every rule is re-checked here, whatever the browser did. */
export async function submitVanCheck(_prev: CheckState, fd: FormData): Promise<CheckState> {
  const user = await requireUser();

  const vanId = String(fd.get("van") ?? "");
  if (!uuid(vanId)) return { error: "Choose the van you checked." };
  const van = await db().query("SELECT 1 FROM vans WHERE id = $1 AND active", [vanId]);
  if (!van.rows[0]) return { error: "That van is not on the active list. Pick another." };

  const answers: Record<string, boolean | string> = {};
  for (const item of CHECK_ITEMS) {
    const answer = fd.get(item.key);
    if (answer !== "yes" && answer !== "no") return { error: `Answer Yes or No for "${item.label}".` };
    const ok = answer === "yes";
    const note = ok ? "" : String(fd.get(`${item.key}_note`) ?? "").trim().slice(0, 500);
    if (!ok && !note) return { error: `Explain why for "${item.label}".` };
    answers[`${item.key}_ok`] = ok;
    answers[`${item.key}_note`] = note;
  }

  const condition = fd.get("condition");
  if (!isCondition(condition)) return { error: "Choose the overall condition of the van." };
  const notes = String(fd.get("notes") ?? "").trim().slice(0, 2000);
  const tyrePressure = String(fd.get("tyre_pressure") ?? "").trim().slice(0, 60);
  if (condition !== "compliant" && !notes) return { error: "Add a note explaining what needs attention." };

  // Photos: each is decoded to make sure it really is a picture. Nothing is saved unless every photo and the whole check are fine.
  const files = fd.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  const photos: ProcessedImage[] = [];
  if (files.length > 0) {
    if (!storageConfigured()) return { error: "Photos cannot be uploaded yet because file storage is not set up. Submit the check without photos, or ask an administrator." };
    if (files.length > MAX_VAN_PHOTOS) return { error: `You can add up to ${MAX_VAN_PHOTOS} photos to a check.` };
    if (files.reduce((n, f) => n + f.size, 0) > MAX_UPLOAD_BYTES) return { error: `Those photos are too large together (the limit is ${MAX_UPLOAD_BYTES / 1024 / 1024} MB).` };
    for (const f of files) {
      const p = await processImage(f);
      if ("error" in p) {
        return { error: p.error === "toobig" ? `"${f.name}" is too large. The limit is ${MAX_IMAGE_BYTES / 1024 / 1024} MB per photo.` : `"${f.name}" is not a usable JPEG, PNG or WebP image. Nothing was submitted.` };
      }
      photos.push(p);
    }
  }

  const saved: string[] = [];
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const check = await client.query<{ id: string }>(
      `INSERT INTO van_checks (van_id, checked_by, oil_ok, oil_note, tyres_ok, tyres_note, lights_ok, lights_note,
                               dashboard_ok, dashboard_note, clean_ok, clean_note, condition, notes, tyre_pressure)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
      [
        vanId, user.id,
        answers.oil_ok, answers.oil_note, answers.tyres_ok, answers.tyres_note, answers.lights_ok, answers.lights_note,
        answers.dashboard_ok, answers.dashboard_note, answers.clean_ok, answers.clean_note,
        condition, notes, tyrePressure,
      ]
    );
    for (const img of photos) {
      const key = `${randomUUID()}.${img.contentType === "image/png" ? "png" : img.contentType === "image/webp" ? "webp" : "jpg"}`;
      const thumbKey = `${randomUUID()}.jpg`;
      await saveFile(key, img.buf);
      saved.push(key);
      await saveFile(thumbKey, img.thumb);
      saved.push(thumbKey);
      await client.query(
        `INSERT INTO van_check_images (check_id, original_filename, content_type, size_bytes, width, height, storage_key, thumb_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [check.rows[0].id, img.name, img.contentType, img.buf.length, img.width, img.height, key, thumbKey]
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    for (const k of saved) await deleteFile(k); // don't leave orphan files behind
    throw err;
  } finally {
    client.release();
  }
  revalidatePath("/vans", "layout");
  revalidatePath("/");
  // Checks submitted from a vehicle's own page (administrators only) go back to it.
  if (user.role === "admin" && fd.get("from") === "vehicle") redirect(`/vans/${vanId}?done=checked`);
  redirect("/vans?done=checked");
}

// Vehicle management is admin-only, checked on the server.

const REG = /^[A-Z0-9][A-Z0-9 -]{1,11}$/;
const cleanReg = (v: FormDataEntryValue | null) => String(v ?? "").toUpperCase().replace(/\s+/g, " ").trim();

export async function addVan(_prev: CheckState, fd: FormData): Promise<CheckState> {
  await requireAdmin();
  const registration = cleanReg(fd.get("registration"));
  const description = String(fd.get("description") ?? "").trim().slice(0, 80);
  if (!REG.test(registration)) return { error: "Enter a valid registration (letters, numbers, spaces or hyphens, 2 to 12 characters)." };
  let id: string;
  try {
    const r = await db().query<{ id: string }>("INSERT INTO vans (registration, description) VALUES ($1, $2) RETURNING id", [registration, description]);
    id = r.rows[0].id;
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { error: "That registration is already on the list." };
    throw e;
  }
  revalidatePath("/vans");
  revalidatePath("/");
  // Straight to the new vehicle, so its road tax, MOT, service and insurance dates can be entered.
  redirect(`/vans/${id}?done=added`);
}

/** Change a vehicle's registration or make and model. */
export async function updateVan(id: string, _prev: CheckState, fd: FormData): Promise<CheckState> {
  await requireAdmin();
  if (!uuid(id)) return { error: "That van no longer exists." };
  const registration = cleanReg(fd.get("registration"));
  const description = String(fd.get("description") ?? "").trim().slice(0, 80);
  if (!REG.test(registration)) return { error: "Enter a valid registration (letters, numbers, spaces or hyphens, 2 to 12 characters)." };
  try {
    const r = await db().query("UPDATE vans SET registration = $2, description = $3 WHERE id = $1", [id, registration, description]);
    if (r.rowCount === 0) return { error: "That van no longer exists." };
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { error: "That registration is already on the list." };
    throw e;
  }
  revalidatePath("/vans", "layout");
  redirect(`/vans/${id}?done=updated`);
}

/** Deactivating hides a van from the check form and reminders. Its past checks are kept. */
export async function setVanActive(id: string, active: boolean) {
  await requireAdmin();
  if (!uuid(id)) redirect(VEHICLES);
  await db().query("UPDATE vans SET active = $2 WHERE id = $1", [id, active]);
  revalidatePath("/vans", "layout");
  revalidatePath("/");
  redirect(`/vans/${id}?done=${active ? "restored" : "deactivated"}`);
}

/**
 * Set, change or clear one of a van's four key dates, and choose whether reminders are sent (14 days, 7 days and on the day).
 * Changing or clearing a date completes any reminder notifications still open for it.
 */
export async function saveVanDate(vanId: string, kind: string, _prev: CheckState, fd: FormData): Promise<CheckState> {
  const admin = await requireAdmin();
  if (!uuid(vanId) || !isDateKind(kind)) return { error: "That van no longer exists." };
  const clear = fd.get("intent") === "clear";
  const due = String(fd.get("due_date") ?? "").trim();
  const reminders = fd.get("reminders") === "on";
  if (!clear && !isValidDate(due)) return { error: "Enter the next due date." };

  const van = await db().query("SELECT 1 FROM vans WHERE id = $1", [vanId]);
  if (!van.rows[0]) return { error: "That van no longer exists." };

  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO van_dates (van_id, kind, due_date, reminders, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (van_id, kind) DO UPDATE SET due_date = $3, reminders = $4, updated_by = $5, updated_at = now()`,
      [vanId, kind, clear ? null : due, reminders, admin.id]
    );
    // Whatever the reminders were about is now dealt with (or switched off): complete them.
    await client.query(
      `UPDATE notifications SET read_at = now()
        WHERE read_at IS NULL AND ref_id IN (SELECT id FROM van_date_reminders WHERE van_id = $1 AND kind = $2)`,
      [vanId, kind]
    );
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  // A new date that is already inside 30 days is reminded about straight away.
  await sendVanDateReminders(true).catch(() => {});
  revalidatePath("/vans", "layout");
  redirect(`/vans/${vanId}?done=date`);
}

/**
 * Save a vehicle's warranty: who provides it, the reference, when it started, what it covers, and the date it ends.
 * The end date is kept with the other key dates (kind "warranty") so it gets the same status, reminders and calendar entry.
 * "Clear warranty" removes the lot. Changing or clearing the end date completes any reminders still open for it.
 */
export async function saveVanWarranty(vanId: string, _prev: CheckState, fd: FormData): Promise<CheckState> {
  const admin = await requireAdmin();
  if (!uuid(vanId)) return { error: "That van no longer exists." };
  const clear = fd.get("intent") === "clear";
  const provider = String(fd.get("provider") ?? "").trim().slice(0, 120);
  const reference = String(fd.get("reference") ?? "").trim().slice(0, 80);
  const details = String(fd.get("details") ?? "").trim().slice(0, 2000);
  const start = String(fd.get("start_date") ?? "").trim();
  const end = String(fd.get("end_date") ?? "").trim();
  const reminders = fd.get("reminders") === "on";
  if (!clear) {
    if (start && !isValidDate(start)) return { error: "Enter a real start date, or leave it empty." };
    if (!isValidDate(end)) return { error: "Enter the date the warranty ends." };
    if (start && start > end) return { error: "The warranty cannot end before it starts." };
  }

  const van = await db().query("SELECT 1 FROM vans WHERE id = $1", [vanId]);
  if (!van.rows[0]) return { error: "That van no longer exists." };

  const client = await db().connect();
  try {
    await client.query("BEGIN");
    if (clear) {
      await client.query("DELETE FROM van_warranty WHERE van_id = $1", [vanId]);
    } else {
      await client.query(
        `INSERT INTO van_warranty (van_id, provider, reference, start_date, details, updated_by, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, now())
         ON CONFLICT (van_id) DO UPDATE SET provider = $2, reference = $3, start_date = $4, details = $5, updated_by = $6, updated_at = now()`,
        [vanId, provider, reference, start || null, details, admin.id]
      );
    }
    await client.query(
      `INSERT INTO van_dates (van_id, kind, due_date, reminders, updated_by, updated_at)
       VALUES ($1, 'warranty', $2, $3, $4, now())
       ON CONFLICT (van_id, kind) DO UPDATE SET due_date = $2, reminders = $3, updated_by = $4, updated_at = now()`,
      [vanId, clear ? null : end, reminders, admin.id]
    );
    await client.query(
      `UPDATE notifications SET read_at = now()
        WHERE read_at IS NULL AND ref_id IN (SELECT id FROM van_date_reminders WHERE van_id = $1 AND kind = 'warranty')`,
      [vanId]
    );
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  await sendVanDateReminders(true).catch(() => {});
  revalidatePath("/vans", "layout");
  redirect(`/vans/${vanId}?done=${clear ? "warrantycleared" : "warranty"}`);
}
