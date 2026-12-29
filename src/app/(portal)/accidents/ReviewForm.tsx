"use client";
import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { submitReview, type ReviewState } from "./actions";
import { SignaturePad } from "@/components/SignaturePad";

const field = "rounded border border-line bg-white px-3 py-2 font-normal";
const MAX_SIGNERS = 6;

function Submit() {
  const { pending } = useFormStatus();
  return <button disabled={pending} className="self-start btn-primary disabled:opacity-60">{pending ? "Saving..." : "Complete review"}</button>;
}

/** The Accidents and reporting review form. Everything on it is required. `now` is London time; `reviewer` is the admin's name. */
export function ReviewForm({ reportId, now, reviewer }: { reportId: string; now: string; reviewer: string }) {
  const [state, action] = useFormState<ReviewState, FormData>(submitReview.bind(null, reportId), {});
  const [signers, setSigners] = useState([0]);
  const [next, setNext] = useState(1);
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-medium">Date and time of review
          <input type="datetime-local" name="reviewed_at" required defaultValue={now} max={now} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Reviewer name
          <input name="reviewer_name" required maxLength={120} defaultValue={reviewer} autoComplete="off" className={field} />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">Recorded discussion
        <textarea name="discussion" required rows={4} maxLength={5000} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">Next steps
        <textarea name="next_steps" required rows={3} maxLength={3000} placeholder="Write None if there are none" className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">Actions required
        <textarea name="actions_required" required rows={3} maxLength={3000} placeholder="Write None if there are none" className={field} />
      </label>

      <fieldset className="flex flex-col gap-3 rounded border border-line p-3">
        <legend className="px-1 text-sm font-medium">Signature of those involved</legend>
        {signers.map((id, i) => (
          <div key={id} className="flex flex-col gap-2 border-b border-line pb-3 last:border-b-0 last:pb-0">
            <label className="flex flex-col gap-1 text-sm font-medium">Name of person {i + 1}
              <input name="signer_name" required maxLength={120} autoComplete="off" className={field} />
            </label>
            <SignaturePad name="signer_signature" label={`Signature of person ${i + 1}`} />
            {signers.length > 1 && <button type="button" onClick={() => setSigners(signers.filter((s) => s !== id))} className="btn-sm self-start">Remove this person</button>}
          </div>
        ))}
        {signers.length < MAX_SIGNERS && (
          <button type="button" onClick={() => { setSigners([...signers, next]); setNext(next + 1); }} className="btn-outline btn-sm self-start">Add another person</button>
        )}
      </fieldset>

      <SignaturePad name="reviewer_signature" label="Reviewer signature" />

      {state?.error && <p role="alert" className="rounded border border-danger bg-white p-3 text-sm text-danger">{state?.error}</p>}
      <Submit />
    </form>
  );
}
