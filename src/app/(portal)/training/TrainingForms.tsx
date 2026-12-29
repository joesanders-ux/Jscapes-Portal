"use client";
import { useState, type FormEvent } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { updateTraining, uploadTraining, type TrainingState } from "./actions";
import { DOC_ACCEPT, MAX_DOC_BYTES, MAX_VIDEO_BYTES, TRAINING_SECTIONS, VIDEO_ACCEPT, type TrainingKind } from "@/lib/training-shared";

const field = "h-11 rounded border border-line bg-white px-3 font-normal";
const area = "rounded border border-line bg-white px-3 py-2 font-normal";

function Submit({ label, busy }: { label: string; busy: string }) {
  const { pending } = useFormStatus();
  return <button disabled={pending} className="btn-primary">{pending ? busy : label}</button>;
}
const ErrorLine = ({ error }: { error?: string }) =>
  error ? <p role="alert" className="rounded border border-danger bg-white p-3 text-sm text-danger">{error}</p> : null;

const KINDS: { key: TrainingKind; label: string }[] = [
  { key: "video", label: "Video file" },
  { key: "link", label: "Video link" },
  { key: "document", label: "Document" },
];

/** Admin: add a video file, a link to a video, or a document to a section. The server checks everything again. */
export function UploadForm({ section }: { section: string }) {
  const [state, action] = useFormState<TrainingState, FormData>(uploadTraining, {});
  const [kind, setKind] = useState<TrainingKind>("video");
  const [clientError, setClientError] = useState("");

  // A friendly size check before a big file is sent. The server enforces the same limits.
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    setClientError("");
    if (kind === "link") return;
    const f = new FormData(e.currentTarget).get("file");
    const max = kind === "video" ? MAX_VIDEO_BYTES : MAX_DOC_BYTES;
    if (f instanceof File && f.size > max) {
      e.preventDefault();
      setClientError(`That file is too large. The limit is ${max / 1024 / 1024} MB${kind === "video" ? ". For a bigger video, add it as a video link instead." : "."}`);
    }
  }

  return (
    <form action={action} onSubmit={onSubmit} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-medium">Section
          <select name="section" defaultValue={section} className={field}>
            {TRAINING_SECTIONS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">What are you adding?
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as TrainingKind)} className={field}>
            {KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">Title
        <input name="title" required maxLength={150} placeholder="For example How to book a job in ServiceM8" className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">Description (optional)
        <textarea name="description" rows={2} maxLength={500} className={area} />
      </label>
      {kind === "link" ? (
        <label className="flex flex-col gap-1 text-sm font-medium">Video link
          <input name="url" type="url" required placeholder="https://" className={field} />
          <span className="text-xs font-normal text-ink-muted">For a video on YouTube, Loom, Vimeo or similar. It opens in a new tab.</span>
        </label>
      ) : (
        <label className="flex flex-col gap-1 text-sm font-medium">{kind === "video" ? "Video file" : "Document"}
          <input key={kind} name="file" type="file" required accept={kind === "video" ? VIDEO_ACCEPT : DOC_ACCEPT} className="rounded border border-line bg-white p-2 font-normal" />
          <span className="text-xs font-normal text-ink-muted">
            {kind === "video" ? "MP4 (best), WebM or MOV, up to 100 MB." : "PDF, Word, PowerPoint or Excel, up to 50 MB."}
          </span>
        </label>
      )}
      <ErrorLine error={clientError || state?.error} />
      <div><Submit label="Add to training" busy={kind === "link" ? "Saving..." : "Uploading, please wait..."} /></div>
    </form>
  );
}

/** Admin: change an item's title, description or section. */
export function EditForm({ item }: { item: { id: string; section: string; title: string; description: string } }) {
  const [state, action] = useFormState<TrainingState, FormData>(updateTraining.bind(null, item.id), {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium">Section
        <select name="section" defaultValue={item.section} className={field}>
          {TRAINING_SECTIONS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">Title
        <input name="title" required maxLength={150} defaultValue={item.title} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">Description (optional)
        <textarea name="description" rows={2} maxLength={500} defaultValue={item.description} className={area} />
      </label>
      <ErrorLine error={state?.error} />
      <div><Submit label="Save changes" busy="Saving..." /></div>
    </form>
  );
}
