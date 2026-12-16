"use client";
import { useState } from "react";

type Person = { id: string; name: string };

/**
 * The admin form for the Team of the Quarter: tick the people in the team. Save stays off until at least one is
 * ticked (the server checks again and ignores a save with nobody in it).
 */
export function TeamOfQuarterForm({ action, people, chosen, teamName, message, feedback, quarterLabel }: {
  action: (fd: FormData) => void | Promise<void>;
  people: Person[]; chosen: string[]; teamName: string; message: string; feedback: string; quarterLabel: string;
}) {
  const [picked, setPicked] = useState<string[]>(chosen);
  const box = "rounded border border-line bg-white px-3 py-2 font-normal";
  return (
    <form action={action} className="flex flex-col gap-3">
      <p className="text-sm text-ink-muted">Everyone sees this on their dashboard for {quarterLabel}.</p>
      <label className="flex flex-col gap-1 text-sm font-medium">Team name (optional)
        <input name="team_name" maxLength={80} defaultValue={teamName} placeholder="For example the Worcester crew" className={`h-10 ${box}`} />
      </label>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-medium">Who is in the team ({picked.length} chosen)</legend>
        <div className="grid max-h-56 gap-1 overflow-y-auto rounded border border-line bg-white p-2 sm:grid-cols-2">
          {people.map((p) => (
            <label key={p.id} className="flex min-h-9 items-center gap-2 rounded px-2 text-sm has-[:checked]:bg-brand-soft">
              <input
                type="checkbox"
                name="member"
                value={p.id}
                checked={picked.includes(p.id)}
                onChange={(e) => setPicked((cur) => (e.target.checked ? [...cur, p.id] : cur.filter((x) => x !== p.id)))}
                className="h-5 w-5 accent-brand-text"
              />
              {p.name}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1 text-sm font-medium">Why they were chosen
        <textarea name="message" rows={2} maxLength={300} defaultValue={message} className={box} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">Feedback for the team (everyone can read it)
        <textarea name="feedback" rows={4} maxLength={600} defaultValue={feedback} placeholder="A few words of thanks or feedback" className={box} />
      </label>
      <button disabled={picked.length === 0} className="self-start btn-primary">Save</button>
      {picked.length === 0 && <p className="text-sm text-ink-muted" role="status">Tick at least one person to save.</p>}
    </form>
  );
}
