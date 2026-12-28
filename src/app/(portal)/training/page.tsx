import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { FormDialog } from "@/components/FormDialog";
import { storageConfigured } from "@/lib/storage";
import { TRAINING_SECTIONS, fmtSize, type TrainingKind } from "@/lib/training-shared";
import { deleteTraining } from "./actions";
import { EditForm, UploadForm } from "./TrainingForms";

type Search = { tab?: string; done?: string };

const DONE: Record<string, string> = {
  added: "Added to training.",
  saved: "Changes saved.",
  deleted: "Deleted.",
};

type Item = {
  id: string; section: string; kind: TrainingKind; title: string; description: string; storage_key: string | null;
  url: string | null; size_bytes: string; created_at: Date;
};

const fmtDate = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/London" }).format(d);
const TYPE_LABEL: Record<string, string> = { pdf: "PDF", docx: "Word", pptx: "PowerPoint", xlsx: "Excel" };

export default async function TrainingPage({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const isAdmin = user.role === "admin";
  const section = TRAINING_SECTIONS.find((s) => s.key === searchParams.tab) ?? TRAINING_SECTIONS[0];
  const done = searchParams.done ? DONE[searchParams.done] : undefined;

  const [itemsRes, countsRes] = await Promise.all([
    db().query<Item>(
      `SELECT id, section, kind, title, description, storage_key, url, size_bytes::text AS size_bytes, created_at
         FROM training_items WHERE section = $1 ORDER BY created_at DESC`,
      [section.key]
    ),
    db().query<{ section: string; n: number }>("SELECT section, count(*)::int AS n FROM training_items GROUP BY section"),
  ]);
  const items = itemsRes.rows;
  const videos = items.filter((i) => i.kind !== "document");
  const docs = items.filter((i) => i.kind === "document");
  const countOf = (key: string) => countsRes.rows.find((c) => c.section === key)?.n ?? 0;

  const adminControls = (i: Item) =>
    isAdmin && (
      <div className="mt-2 flex flex-wrap gap-2">
        <FormDialog label={<>Edit<span className="sr-only"> {i.title}</span></>} title="Edit training item" triggerClassName="btn-sm">
          <EditForm item={{ id: i.id, section: i.section, title: i.title, description: i.description }} />
        </FormDialog>
        <FormDialog label={<>Delete<span className="sr-only"> {i.title}</span></>} title="Delete training item" triggerClassName="btn-sm">
          <p className="mb-3 text-sm">Delete <span className="font-semibold">{i.title}</span>? Staff will no longer be able to see it. This cannot be undone.</p>
          <form action={deleteTraining.bind(null, i.id)}><button className="btn-primary">Yes, delete it</button></form>
        </FormDialog>
      </div>
    );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">SOP &amp; Training</h1>
        {isAdmin && (
          <FormDialog label="Add video or document" title="Add to SOP & Training" triggerClassName="btn-primary">
            {storageConfigured() ? null : (
              <p role="status" className="mb-3 rounded border border-warn bg-white p-3 text-sm">File uploads are not switched on yet (the FILES_DIR variable is missing in Railway). You can still add a video link.</p>
            )}
            <UploadForm section={section.key} />
          </FormDialog>
        )}
      </div>

      <nav aria-label="Training sections" className="seg self-start">
        {TRAINING_SECTIONS.map((s) => (
          <Link key={s.key} href={`/training?tab=${s.key}`} aria-current={s.key === section.key ? "page" : undefined} className="seg-item">
            {s.label} ({countOf(s.key)})
          </Link>
        ))}
      </nav>

      {done && <p role="status" className="rounded border border-brand bg-brand-soft p-3 text-sm">{done}</p>}

      {items.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface-raised p-4 text-ink-muted">
          {isAdmin ? `Nothing in ${section.label} yet. Use Add video or document to add the first one.` : `Nothing has been added to ${section.label} yet.`}
        </p>
      ) : (
        <>
          <section aria-labelledby="vid-h" className="flex flex-col gap-3">
            <h2 id="vid-h" className="text-lg font-semibold">Videos</h2>
            {videos.length === 0 ? (
              <p className="text-sm text-ink-muted">No videos in {section.label} yet.</p>
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {videos.map((v) => (
                  <li key={v.id} className="flex flex-col rounded-xl border border-line bg-surface-raised p-4 shadow-sm">
                    <p className="text-xs font-semibold text-ink-muted"><span aria-hidden="true">▶ </span>{v.kind === "link" ? "Video link" : "Video"}</p>
                    <h3 className="mt-1 font-semibold">{v.title}</h3>
                    {v.description && <p className="mt-1 text-sm">{v.description}</p>}
                    <p className="mt-1 text-xs text-ink-muted">Added {fmtDate(v.created_at)}{v.kind === "video" ? `, ${fmtSize(Number(v.size_bytes))}` : ""}</p>
                    <div className="mt-3">
                      {v.kind === "link" && v.url ? (
                        <a href={v.url} target="_blank" rel="noopener noreferrer" className="btn-primary btn-sm">Watch video<span className="sr-only"> {v.title} (opens in a new tab)</span></a>
                      ) : (
                        <Link href={`/training/watch/${v.id}`} className="btn-primary btn-sm">Watch video<span className="sr-only"> {v.title}</span></Link>
                      )}
                    </div>
                    {adminControls(v)}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="doc-h" className="flex flex-col gap-3">
            <h2 id="doc-h" className="text-lg font-semibold">Documents</h2>
            {docs.length === 0 ? (
              <p className="text-sm text-ink-muted">No documents in {section.label} yet.</p>
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {docs.map((d) => {
                  const ext = d.storage_key?.split(".").pop() ?? "";
                  return (
                    <li key={d.id} className="flex flex-col rounded-xl border border-line bg-surface-raised p-4 shadow-sm">
                      <p className="text-xs font-semibold text-ink-muted">{TYPE_LABEL[ext] ?? "Document"}</p>
                      <h3 className="mt-1 font-semibold">{d.title}</h3>
                      {d.description && <p className="mt-1 text-sm">{d.description}</p>}
                      <p className="mt-1 text-xs text-ink-muted">Added {fmtDate(d.created_at)}, {fmtSize(Number(d.size_bytes))}</p>
                      <div className="mt-3">
                        <a href={`/training/file/${d.id}`} {...(ext === "pdf" ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="btn-primary btn-sm">
                          {ext === "pdf" ? "Open document" : "Download document"}<span className="sr-only"> {d.title}</span>
                        </a>
                      </div>
                      {adminControls(d)}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
