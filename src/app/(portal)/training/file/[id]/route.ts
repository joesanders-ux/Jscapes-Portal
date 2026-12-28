import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { readStoredFile, storedFileSize, streamStoredFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

// Sends one training file to a signed-in person. Files are never in a public folder, so a link only works while signed in.
// Videos are sent in parts on request (Range), so they can be played and skipped through without loading the whole file.
export async function GET(req: Request, { params }: { params: { id: string } }) {
  await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return new Response("Not found", { status: 404 });
  const { rows } = await db().query<{ storage_key: string | null; kind: string; content_type: string; title: string; original_filename: string }>(
    "SELECT storage_key, kind, content_type, title, original_filename FROM training_items WHERE id = $1", [params.id]
  );
  const row = rows[0];
  if (!row || !row.storage_key) return new Response("Not found", { status: 404 });

  const ext = row.storage_key.split(".").pop() ?? "";
  const slug = row.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "training";
  // PDFs and videos show in the browser; Word, PowerPoint and Excel files are downloaded.
  const inline = ext === "pdf" || row.kind === "video";
  const base = {
    "Content-Type": row.content_type || "application/octet-stream",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${slug}.${ext}"`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store",
    "Accept-Ranges": "bytes",
  };
  const missing = () => new Response("This file is missing from storage. Ask an administrator to upload it again.", { status: 404 });

  if (row.kind !== "video") {
    try {
      const data = await readStoredFile(row.storage_key);
      return new Response(new Uint8Array(data), { headers: { ...base, "Content-Length": String(data.length) } });
    } catch {
      return missing();
    }
  }

  let size: number;
  try {
    size = await storedFileSize(row.storage_key);
  } catch {
    return missing();
  }
  const range = req.headers.get("range");
  if (!range) {
    return new Response(streamStoredFile(row.storage_key, 0, Math.max(0, size - 1)), { headers: { ...base, "Content-Length": String(size) } });
  }
  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  let start = m && m[1] !== "" ? Number(m[1]) : NaN;
  let end = m && m[2] !== "" ? Number(m[2]) : NaN;
  if (!m || (Number.isNaN(start) && Number.isNaN(end))) return new Response("Bad range", { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  if (Number.isNaN(start)) { start = Math.max(0, size - end); end = size - 1; }       // "bytes=-500": the last 500 bytes
  else if (Number.isNaN(end) || end >= size) end = size - 1;
  if (start > end || start >= size) return new Response("Bad range", { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  return new Response(streamStoredFile(row.storage_key, start, end), {
    status: 206,
    headers: { ...base, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
  });
}
