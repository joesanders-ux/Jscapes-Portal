import { db } from "@/lib/db";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { MAX_PDF_BYTES, storageConfigured } from "@/lib/storage";
import { addCategory, addDocument, archiveDocument, removeCategory, restoreDocument, updateDocument } from "./actions";
import { FormDialog } from "@/components/FormDialog";

type Version = {
  id: string;
  document_id: string;
  title: string;
  category: string;
  archived_at: Date | null;
  version_number: number;
  is_current: boolean;
  original_filename: string;
  size_bytes: number;
  note: string;
  uploaded_at: Date;
  uploaded_by_name: string | null;
};

type Doc = { id: string; title: string; category: string; archivedAt: Date | null; current?: Version; previous: Version[] };

const ERRORS: Record<string, string> = {
  storage: "File storage is not set up yet, so nothing can be uploaded. Set FILES_DIR to a Railway Volume (see the README).",
  title: "Enter a title for the document.",
  edittitle: "The document needs a name. Nothing was changed.",
  nofile: "Choose a PDF file to upload.",
  toobig: `That file is too large. The limit is ${MAX_PDF_BYTES / 1024 / 1024} MB.`,
  notpdf: "That file is not a PDF. Only PDF files can be uploaded.",
  missing: "That document no longer exists, or it was already changed.",
  archived: "That document is archived. Restore it before uploading a new version.",
  categoryused: "That category still has documents in it. Move or archive-and-move them first.",
};
const DONE: Record<string, string> = {
  added: "Document uploaded. Staff can see it now.",
  version: "New version uploaded. It is now the current version, and the old one is kept under previous versions.",
  archived: "Document archived. Staff can no longer see it. Nothing was deleted, and you can restore it under Archived documents.",
  restored: "Document restored. Staff can see it again.",
  updated: "Document updated.",
  categoryadded: "Category added. It is ready to use.",
  categoryremoved: "Category removed.",
};

const fmtDate = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/London" }).format(d);
const fmtSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

const input = "rounded border border-line bg-white px-3 py-2 font-normal";
const primary = "self-start btn-primary";
const small = "btn-sm";

/** Pick a category from the list, or type a new one (a typed name wins). */
function CategoryField({ categories, defaultValue = "", pick = true }: { categories: string[]; defaultValue?: string; pick?: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      {pick && (
        <label className="flex flex-col gap-1 text-sm font-medium">Category
          <select name="category" defaultValue={defaultValue || categories[0]} className={`${input} h-10 py-0`}>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      )}
      <label className="flex flex-col gap-1 text-sm font-medium">{pick ? "Or a new category" : "Category name"}
        <input name="new_category" maxLength={60} required={!pick} placeholder="For example Weeding or Properties" autoComplete="off" className={input} />
      </label>
    </div>
  );
}

function DocCard({ d, isAdmin, categories }: { d: Doc; isAdmin: boolean; categories: string[] }) {
  const archived = d.archivedAt !== null;
  return (
    <li className={`rounded-lg border border-line p-4 ${archived ? "bg-surface" : "bg-surface-raised"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg font-semibold">{d.title}</h3>
        {archived && <span className="rounded border border-line px-2 py-0.5 text-xs font-semibold text-ink-muted">ARCHIVED {fmtDate(d.archivedAt!)}</span>}
      </div>

      {d.current && (
        <div className={`mt-2 rounded border p-3 ${archived ? "border-line bg-white" : "border-brand bg-brand-soft"}`}>
          <p className="flex flex-wrap items-center gap-2">
            <span className={`rounded px-2 py-0.5 text-xs font-bold ${archived ? "border border-line text-ink-muted" : "bg-brand text-brand-ink"}`}>
              {archived ? "LAST CURRENT VERSION" : "CURRENT VERSION"}
            </span>
            <span className="text-sm">
              Version {d.current.version_number}, uploaded {fmtDate(d.current.uploaded_at)}
              {d.current.uploaded_by_name ? ` by ${d.current.uploaded_by_name}` : ""} ({fmtSize(d.current.size_bytes)})
            </span>
          </p>
          {d.current.note && <p className="mt-1 text-sm">{d.current.note}</p>}
          <a
            href={`/health-safety/file/${d.current.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-block btn-outline text-sm"
          >
            Open PDF<span className="sr-only"> (opens in a new tab): {d.title}</span>
          </a>
        </div>
      )}

      {d.previous.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-medium">Previous versions ({d.previous.length})</summary>
          <ul className="mt-2 flex flex-col gap-2">
            {d.previous.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="rounded border border-line px-2 py-0.5 text-xs font-semibold text-ink-muted">Superseded</span>
                <span>Version {v.version_number}, uploaded {fmtDate(v.uploaded_at)}</span>
                <a href={`/health-safety/file/${v.id}`} target="_blank" rel="noopener noreferrer" className="text-brand-text underline">
                  Open<span className="sr-only"> version {v.version_number} of {d.title} (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}

      {isAdmin && (
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-3">
          <FormDialog
            label={
              <>
                <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                Edit<span className="sr-only"> document: {d.title}</span>
              </>
            }
            title={`Edit document: ${d.title}`}
            triggerClassName="btn-sm"
          >
            <form action={updateDocument.bind(null, d.id)} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-sm font-medium">Document name
                <input name="title" required maxLength={150} defaultValue={d.title} className={input} />
              </label>
              <CategoryField categories={categories} defaultValue={d.category} />
              <p className="text-sm text-ink-muted">Only the name and category change. The PDF and its versions stay as they are.</p>
              <button className={primary}>Save changes</button>
            </form>
          </FormDialog>
        </div>
      )}

      {isAdmin && (
        <form action={(archived ? restoreDocument : archiveDocument).bind(null, d.id)} className="mt-3 flex flex-wrap items-center gap-3">
          <button className={small}>{archived ? "Restore document" : "Archive document"}</button>
          <span className="text-sm text-ink-muted">
            {archived ? "Staff will be able to see it again." : "Hides it from staff. Nothing is deleted, and you can restore it later."}
          </span>
        </form>
      )}
    </li>
  );
}

export default async function HealthSafetyPage({ searchParams }: { searchParams: { error?: string; done?: string; archived?: string; cat?: string } }) {
  const user = await requireUser();
  const isAdmin = user.role === "admin";
  const error = searchParams.error ? ERRORS[searchParams.error] : undefined;
  const done = searchParams.done ? DONE[searchParams.done] : undefined;
  // Errors from the upload form show inside its pop-up, which opens again so the person can correct it.
  const uploadOpen = Boolean(error) && ["title", "nofile", "toobig", "notpdf", "storage"].includes(searchParams.error ?? "");
  const showArchived = isAdmin && searchParams.archived === "1";

  // Staff never receive archived documents; the filter is in the query, not just the page.
  const { rows } = await db().query<Version>(
    `SELECT v.id, v.document_id, d.title, d.category, d.archived_at, v.version_number, v.is_current, v.original_filename, v.size_bytes, v.note,
            v.uploaded_at, u.name AS uploaded_by_name
       FROM health_safety_versions v
       JOIN health_safety_documents d ON d.id = v.document_id
       LEFT JOIN users u ON u.id = v.uploaded_by
      WHERE ($1::boolean OR d.archived_at IS NULL)
      ORDER BY d.title, v.version_number DESC`,
    [isAdmin]
  );

  // Group versions by document: the current one first, the rest as previous versions.
  const docs = new Map<string, Doc>();
  for (const v of rows) {
    const d = docs.get(v.document_id) ?? { id: v.document_id, title: v.title, category: v.category, archivedAt: v.archived_at, previous: [] };
    if (v.is_current) d.current = v;
    else d.previous.push(v);
    docs.set(v.document_id, d);
  }
  const listed = await db().query<{ name: string }>("SELECT name FROM health_safety_categories ORDER BY lower(name)");
  const all = [...docs.values()];
  const active = all.filter((d) => d.archivedAt === null);
  const archived = all.filter((d) => d.archivedAt !== null);
  const canUpload = isAdmin && storageConfigured();
  // Categories: the saved list plus any a document uses (first spelling wins when only the case differs), A to Z.
  // Empty categories are only shown to admins, who can remove them.
  const byCategory = new Map<string, { name: string; docs: Doc[] }>();
  for (const c of listed.rows) byCategory.set(c.name.toLowerCase(), { name: c.name, docs: [] });
  for (const d of active) {
    const k = d.category.toLowerCase();
    const g = byCategory.get(k) ?? { name: d.category, docs: [] };
    g.docs.push(d);
    byCategory.set(k, g);
  }
  const groups = [...byCategory.values()].filter((g) => isAdmin || g.docs.length > 0).sort((a, b) => a.name.localeCompare(b.name, "en-GB"));
  const usedElsewhere = new Set(all.map((d) => d.category.toLowerCase()));
  const categoryNames = [...new Map([...listed.rows.map((c) => c.name), ...all.map((d) => d.category)].map((n) => [n.toLowerCase(), n])).values()].sort((a, b) => a.localeCompare(b, "en-GB"));
  const openCat = (searchParams.cat ?? "").toLowerCase();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Health and Safety</h1>
        {isAdmin && (
          <div className="flex items-center gap-2">
            {/* Always on show for admins, even when nothing is archived yet. */}
            <Link
              href={showArchived ? "/health-safety" : "/health-safety?archived=1"}
              aria-expanded={showArchived}
              className="btn-outline min-h-11 px-4"
            >
              {showArchived ? "Hide" : "Show"} archived documents ({archived.length})
            </Link>
            <FormDialog label="Add category" title="Add a category" triggerClassName="btn-outline min-h-11 px-4">
              <form action={addCategory} className="flex flex-col gap-3">
                <CategoryField categories={categoryNames} pick={false} />
                <button className={primary}>Add category</button>
              </form>
            </FormDialog>
            {canUpload && (
              <FormDialog
                label={
                  <>
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
                    <span className="sr-only">Upload a document</span>
                  </>
                }
                title="Add a document"
                defaultOpen={uploadOpen}
                triggerClassName="btn-primary h-11 w-11 p-0"
              >
                {error && uploadOpen && <p role="alert" className="mb-3 rounded border border-danger bg-white p-3 text-sm text-danger">{error}</p>}
                <form action={addDocument} className="flex flex-col gap-3">
                  <label className="flex flex-col gap-1 text-sm font-medium">Title
                    <input name="title" required maxLength={150} className={input} />
                  </label>
                  <CategoryField categories={categoryNames} />
                  <label className="flex flex-col gap-1 text-sm font-medium">PDF file (up to {MAX_PDF_BYTES / 1024 / 1024} MB)
                    <input name="file" type="file" accept="application/pdf,.pdf" required className={input} />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">Note for staff (optional)
                    <input name="note" maxLength={500} className={input} />
                  </label>
                  <button className={primary}>Upload document</button>
                </form>
              </FormDialog>
            )}
          </div>
        )}
      </div>
      <p className="text-ink-muted">
        Read the current version of each document. Older versions are kept for reference.
      </p>

      {error && !uploadOpen && <p role="alert" className="rounded border border-danger bg-white p-3 text-sm text-danger">{error}</p>}
      {done && <p role="status" className="rounded border border-brand bg-brand-soft p-3 text-sm">{done}</p>}
      {isAdmin && !storageConfigured() && !error && (
        <p role="alert" className="rounded border border-danger bg-white p-3 text-sm text-danger">{ERRORS.storage}</p>
      )}

      {groups.length === 0 ? (
        <p className="text-ink-muted">No documents have been added yet.{isAdmin ? " Use the upload button at the top right to add the first one." : ""}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {/* One drop-down per category, closed until opened. The category just used stays open after saving. */}
          {groups.map((g) => (
            <details key={g.name} open={g.name.toLowerCase() === openCat} className="group rounded-lg border border-line bg-surface-raised">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                <span className="flex items-baseline gap-2">
                  <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-90">▸</span>
                  <h2 className="text-lg font-semibold">{g.name}</h2>
                </span>
                <span className="rounded-full border border-line bg-white px-2.5 py-0.5 text-sm font-medium text-ink-muted">{g.docs.length} {g.docs.length === 1 ? "document" : "documents"}</span>
              </summary>
              <div className="flex flex-col gap-4 border-t border-line p-4">
              {g.docs.length === 0 && (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-sm text-ink-muted">No documents in this category yet.</p>
                  {!usedElsewhere.has(g.name.toLowerCase()) && (
                    <form action={removeCategory.bind(null, g.name)}><button className="btn-sm">Remove category<span className="sr-only">: {g.name}</span></button></form>
                  )}
                </div>
              )}
              <ul className="flex flex-col gap-4">
                {g.docs.map((d) => <DocCard key={d.id} d={d} isAdmin={isAdmin} categories={categoryNames} />)}
              </ul>
              </div>
            </details>
          ))}
        </div>
      )}

      {showArchived && (
        <section aria-labelledby="archived-docs" className="flex flex-col gap-3 rounded-lg border border-line bg-surface-raised p-4">
          <h2 id="archived-docs" className="font-semibold">Archived documents ({archived.length})</h2>
          <p className="text-sm text-ink-muted">Only admins can see these. Staff cannot open them, even with an old link.</p>
          {archived.length === 0 ? (
            <p className="text-ink-muted">No documents have been archived.</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {archived.map((d) => <DocCard key={d.id} d={d} isAdmin={isAdmin} categories={categoryNames} />)}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
