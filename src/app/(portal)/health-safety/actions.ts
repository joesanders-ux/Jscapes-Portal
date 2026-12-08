"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { deleteFile, MAX_PDF_BYTES, saveFile, storageConfigured } from "@/lib/storage";

const PAGE = "/health-safety";
const uuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

/** Validates the uploaded file and returns its bytes, or an error code for the page to show. */
async function readPdf(fd: FormData): Promise<{ buf: Buffer; name: string } | { error: string }> {
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "nofile" };
  if (file.size > MAX_PDF_BYTES) return { error: "toobig" };
  const buf = Buffer.from(await file.arrayBuffer());
  // Check the file really is a PDF, not just named .pdf.
  if (buf.subarray(0, 5).toString("latin1") !== "%PDF-") return { error: "notpdf" };
  return { buf, name: file.name.slice(0, 200) || "document.pdf" };
}

/**
 * A tidy category name from the form: a name typed in "New category" wins over the one picked from the list.
 * If a category with the same letters already exists in a different case, that spelling is reused.
 */
async function categoryName(fd: FormData): Promise<string> {
  const typed = String(fd.get("new_category") ?? "").trim();
  const raw = typed || String(fd.get("category") ?? "");
  const c = raw.trim().replace(/\s+/g, " ").slice(0, 60) || "General";
  const r = await db().query<{ category: string }>(
    `SELECT name AS category FROM health_safety_categories WHERE lower(name) = lower($1)
     UNION ALL SELECT category FROM health_safety_documents WHERE lower(category) = lower($1) LIMIT 1`,
    [c]
  );
  return r.rows[0]?.category ?? c;
}

// Both actions re-check the admin role on the server. Hiding the form from staff is not security.

export async function addDocument(formData: FormData) {
  const admin = await requireAdmin();
  if (!storageConfigured()) redirect(`${PAGE}?error=storage`);

  const title = String(formData.get("title") ?? "").trim().slice(0, 150);
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (!title) redirect(`${PAGE}?error=title`);
  const pdf = await readPdf(formData);
  if ("error" in pdf) redirect(`${PAGE}?error=${pdf.error}`);
  const category = await categoryName(formData);

  const key = `${randomUUID()}.pdf`;
  await saveFile(key, pdf.buf);
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const doc = await client.query("INSERT INTO health_safety_documents (title, category, created_by) VALUES ($1, $2, $3) RETURNING id", [title, category, admin.id]);
    await client.query(
      `INSERT INTO health_safety_versions (document_id, version_number, is_current, original_filename, size_bytes, storage_key, note, uploaded_by)
       VALUES ($1, 1, true, $2, $3, $4, $5, $6)`,
      [doc.rows[0].id, pdf.name, pdf.buf.length, key, note, admin.id]
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    await deleteFile(key); // don't leave an orphan file behind
    throw err;
  } finally {
    client.release();
  }
  revalidatePath(PAGE);
  redirect(`${PAGE}?done=added&cat=${encodeURIComponent(category)}`);
}

/** Adds a new version. The old current version is kept as a previous version, never replaced. */
export async function addVersion(documentId: string, formData: FormData) {
  const admin = await requireAdmin();
  if (!uuid(documentId)) redirect(`${PAGE}?error=missing`);
  if (!storageConfigured()) redirect(`${PAGE}?error=storage`);

  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  const pdf = await readPdf(formData);
  if ("error" in pdf) redirect(`${PAGE}?error=${pdf.error}`);

  const key = `${randomUUID()}.pdf`;
  await saveFile(key, pdf.buf);
  const client = await db().connect();
  let problem: "missing" | "archived" | null = null;
  try {
    await client.query("BEGIN");
    const lock = await client.query("SELECT archived_at FROM health_safety_documents WHERE id = $1 FOR UPDATE", [documentId]);
    if (!lock.rows[0] || lock.rows[0].archived_at) {
      problem = lock.rows[0] ? "archived" : "missing"; // an archived document must be restored first
      await client.query("ROLLBACK");
    } else {
      const next = await client.query("SELECT COALESCE(MAX(version_number), 0) + 1 AS n FROM health_safety_versions WHERE document_id = $1", [documentId]);
      await client.query("UPDATE health_safety_versions SET is_current = false WHERE document_id = $1 AND is_current", [documentId]);
      await client.query(
        `INSERT INTO health_safety_versions (document_id, version_number, is_current, original_filename, size_bytes, storage_key, note, uploaded_by)
         VALUES ($1, $2, true, $3, $4, $5, $6, $7)`,
        [documentId, next.rows[0].n, pdf.name, pdf.buf.length, key, note, admin.id]
      );
      await client.query("COMMIT");
    }
  } catch (err) {
    await client.query("ROLLBACK");
    await deleteFile(key);
    throw err;
  } finally {
    client.release();
  }
  if (problem) {
    await deleteFile(key);
    redirect(`${PAGE}?error=${problem}`);
  }
  revalidatePath(PAGE);
  redirect(`${PAGE}?done=version`);
}

/** Hides a document from staff. Nothing is deleted: all versions and files are kept. */
export async function archiveDocument(documentId: string) {
  const admin = await requireAdmin();
  if (!uuid(documentId)) redirect(`${PAGE}?error=missing`);
  const res = await db().query(
    "UPDATE health_safety_documents SET archived_at = now(), archived_by = $2 WHERE id = $1 AND archived_at IS NULL",
    [documentId, admin.id]
  );
  revalidatePath(PAGE);
  redirect(`${PAGE}?${res.rowCount ? "done=archived" : "error=missing"}`);
}

export async function restoreDocument(documentId: string) {
  await requireAdmin();
  if (!uuid(documentId)) redirect(`${PAGE}?error=missing`);
  const res = await db().query(
    "UPDATE health_safety_documents SET archived_at = NULL, archived_by = NULL WHERE id = $1 AND archived_at IS NOT NULL",
    [documentId]
  );
  revalidatePath(PAGE);
  redirect(`${PAGE}?${res.rowCount ? "done=restored" : "error=missing"}`);
}

/** Admin: change a document's name and/or category (an archived document too). Versions and files are not touched. */
export async function updateDocument(documentId: string, formData: FormData) {
  await requireAdmin();
  if (!uuid(documentId)) redirect(`${PAGE}?error=missing`);
  const title = String(formData.get("title") ?? "").trim().replace(/\s+/g, " ").slice(0, 150);
  if (!title) redirect(`${PAGE}?error=edittitle`);
  const category = await categoryName(formData);
  const r = await db().query("UPDATE health_safety_documents SET title = $2, category = $3 WHERE id = $1", [documentId, title, category]);
  if (r.rowCount === 0) redirect(`${PAGE}?error=missing`);
  revalidatePath(PAGE);
  redirect(`${PAGE}?done=updated&cat=${encodeURIComponent(category)}`);
}

/** Admin: add a category so documents can be put in it. Adding one that exists already does nothing. */
export async function addCategory(formData: FormData) {
  await requireAdmin();
  const name = await categoryName(formData);
  await db().query("INSERT INTO health_safety_categories (name) VALUES ($1) ON CONFLICT DO NOTHING", [name]);
  revalidatePath(PAGE);
  redirect(`${PAGE}?done=categoryadded&cat=${encodeURIComponent(name)}`);
}

/** Admin: remove a category, only while no document (archived ones included) is in it. */
export async function removeCategory(name: string) {
  await requireAdmin();
  const r = await db().query(
    `DELETE FROM health_safety_categories c WHERE lower(c.name) = lower($1)
        AND NOT EXISTS (SELECT 1 FROM health_safety_documents d WHERE lower(d.category) = lower(c.name))`,
    [name.slice(0, 60)]
  );
  revalidatePath(PAGE);
  redirect(`${PAGE}?${r.rowCount === 0 ? "error=categoryused" : "done=categoryremoved"}`);
}
