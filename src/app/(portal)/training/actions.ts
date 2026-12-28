"use server";
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { deleteFile, saveFile, storageConfigured } from "@/lib/storage";
import { cleanVideoUrl, readTrainingUpload } from "@/lib/training-files";
import { isSection, type TrainingKind } from "@/lib/training-shared";

export type TrainingState = { error?: string };

const uuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);
const text = (fd: FormData, key: string, max: number) => String(fd.get(key) ?? "").trim().slice(0, max);
const done = (what: string, section: string): never => {
  revalidatePath("/training");
  redirect(`/training?tab=${section}&done=${what}`);
};

// Everyone signed in can watch and read. Uploading, changing and deleting are administrators only, re-checked here every time.

export async function uploadTraining(_prev: TrainingState, fd: FormData): Promise<TrainingState> {
  const admin = await requireAdmin();
  const section = fd.get("section");
  if (!isSection(section)) return { error: "Choose which section this belongs in." };
  const kindRaw = String(fd.get("kind") ?? "");
  if (!["video", "link", "document"].includes(kindRaw)) return { error: "Choose what you are adding." };
  const kind = kindRaw as TrainingKind;
  const title = text(fd, "title", 150);
  const description = text(fd, "description", 500);
  if (!title) return { error: "Enter a title." };

  let key: string | null = null;
  let url: string | null = null;
  let filename = "";
  let contentType = "";
  let size = 0;

  if (kind === "link") {
    url = cleanVideoUrl(String(fd.get("url") ?? ""));
    if (!url) return { error: "Enter the video link as a full web address starting with https://." };
  } else {
    if (!storageConfigured()) return { error: "File storage is not set up yet, so files cannot be uploaded. Add the FILES_DIR variable in Railway (see the README)." };
    const up = await readTrainingUpload(fd.get("file"), kind);
    if ("error" in up) return { error: up.error };
    key = `${randomUUID()}.${up.ext}`;
    await saveFile(key, up.buf);
    filename = up.name;
    contentType = up.contentType;
    size = up.buf.length;
  }

  try {
    await db().query(
      `INSERT INTO training_items (section, kind, title, description, storage_key, original_filename, content_type, size_bytes, url, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [section, kind, title, description, key, filename, contentType, size, url, admin.id]
    );
  } catch (e) {
    // Nothing is left behind if the record could not be saved.
    if (key) await deleteFile(key);
    throw e;
  }
  return done("added", section);
}

export async function updateTraining(id: string, _prev: TrainingState, fd: FormData): Promise<TrainingState> {
  await requireAdmin();
  if (!uuid(id)) return { error: "That item no longer exists." };
  const section = fd.get("section");
  const title = text(fd, "title", 150);
  const description = text(fd, "description", 500);
  if (!isSection(section)) return { error: "Choose which section this belongs in." };
  if (!title) return { error: "Enter a title." };
  const r = await db().query("UPDATE training_items SET section = $2, title = $3, description = $4 WHERE id = $1", [id, section, title, description]);
  if (r.rowCount === 0) return { error: "That item no longer exists." };
  return done("saved", section);
}

export async function deleteTraining(id: string) {
  await requireAdmin();
  if (!uuid(id)) redirect("/training");
  const r = await db().query<{ storage_key: string | null; section: string }>("DELETE FROM training_items WHERE id = $1 RETURNING storage_key, section", [id]);
  const row = r.rows[0];
  if (row?.storage_key) await deleteFile(row.storage_key);
  done("deleted", row?.section ?? "ghl");
}
