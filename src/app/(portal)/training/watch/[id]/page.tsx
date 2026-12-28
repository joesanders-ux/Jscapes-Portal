import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { TRAINING_SECTIONS, fmtSize } from "@/lib/training-shared";

export default async function WatchPage({ params }: { params: { id: string } }) {
  await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) notFound();
  const { rows } = await db().query<{ id: string; section: string; kind: string; title: string; description: string; size_bytes: string }>(
    "SELECT id, section, kind, title, description, size_bytes::text AS size_bytes FROM training_items WHERE id = $1 AND kind = 'video'", [params.id]
  );
  const v = rows[0];
  if (!v) notFound();
  const section = TRAINING_SECTIONS.find((s) => s.key === v.section)?.label ?? "";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{v.title}</h1>
        <Link href={`/training?tab=${v.section}`} className="btn-outline">Back to {section}</Link>
      </div>
      {v.description && <p className="max-w-3xl text-sm">{v.description}</p>}
      <video controls preload="metadata" className="max-h-[70vh] w-full rounded-xl border border-line bg-black" src={`/training/file/${v.id}`}>
        Your browser cannot play this video.
      </video>
      <p className="text-sm text-ink-muted">
        If the video will not play, <a href={`/training/file/${v.id}`} className="text-brand-text underline">open or download it here</a> ({fmtSize(Number(v.size_bytes))}).
      </p>
    </div>
  );
}
