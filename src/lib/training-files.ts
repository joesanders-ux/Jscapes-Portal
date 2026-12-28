import "server-only";
import { MAX_DOC_BYTES, MAX_VIDEO_BYTES, type TrainingKind } from "@/lib/training-shared";

// What may be uploaded to SOP & Training, checked on the server: the size, the extension, and that the first bytes really are
// that kind of file (a renamed file of another type is refused).
export const CONTENT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

export type TrainingUpload = { buf: Buffer; ext: string; contentType: string; name: string };

export async function readTrainingUpload(file: FormDataEntryValue | null, kind: Exclude<TrainingKind, "link">): Promise<TrainingUpload | { error: string }> {
  if (!(file instanceof File) || file.size === 0) return { error: kind === "video" ? "Choose the video file to upload." : "Choose the document to upload." };
  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  const allowed = kind === "video" ? ["mp4", "webm", "mov"] : ["pdf", "docx", "pptx", "xlsx"];
  if (!allowed.includes(ext)) return { error: kind === "video" ? "Videos must be MP4, WebM or MOV files." : "Documents must be PDF, Word (.docx), PowerPoint (.pptx) or Excel (.xlsx) files." };
  const max = kind === "video" ? MAX_VIDEO_BYTES : MAX_DOC_BYTES;
  if (file.size > max) return { error: `That file is too large. The limit is ${max / 1024 / 1024} MB${kind === "video" ? ". For a bigger video, add it as a video link instead." : "."}` };
  const buf = Buffer.from(await file.arrayBuffer());
  const head = buf.subarray(0, 12);
  let ok = false;
  if (ext === "pdf") ok = head.subarray(0, 5).toString("latin1") === "%PDF-";
  else if (ext === "docx" || ext === "pptx" || ext === "xlsx") ok = head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
  else if (ext === "mp4" || ext === "mov") ok = head.subarray(4, 8).toString("latin1") === "ftyp";
  else if (ext === "webm") ok = head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
  if (!ok) return { error: "That file does not look like a real ." + ext + " file. Check it opens on your computer, then try again." };
  return { buf, ext, contentType: CONTENT_TYPES[ext], name: file.name.slice(0, 200) };
}

/** A web address for a video link: https only. Returns null if it is not one. */
export function cleanVideoUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" || !u.hostname.includes(".")) return null;
    const s = u.toString();
    return s.length <= 500 ? s : null;
  } catch {
    return null;
  }
}
