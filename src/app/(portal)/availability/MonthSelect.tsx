"use client";
import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { setSelectedDays, type SubmitState } from "./actions";
import { STATUS_META, type Status } from "@/lib/availability-shared";

export type MonthDay = {
  ymd: string;
  num: string;        // "3"
  label: string;      // "Mon 3 Dec"
  inMonth: boolean;
  isToday: boolean;
  weekend: boolean;
  status: Status;     // what is saved for the day (not_provided when nothing is)
  saved: boolean;     // has been submitted, so it is locked
  /** Today or later, in this month, within the year ahead, and not submitted yet. */
  selectable: boolean;
  /** A past day nobody submitted is left blank. */
  showStatus: boolean;
};

function Buttons({ count }: { count: number }) {
  const { pending } = useFormStatus();
  const off = pending || count === 0;
  return (
    <div className="flex flex-wrap gap-2">
      <button name="status" value="available" disabled={off} className="btn-primary disabled:opacity-60">
        <span aria-hidden="true">✓ </span>Mark selected Available
      </button>
      <button name="status" value="not_available" disabled={off} className="btn-outline disabled:opacity-60">
        <span aria-hidden="true">✗ </span>Mark selected Not available
      </button>
    </div>
  );
}

/**
 * The month calendar for "My availability", with multi-select: tick any number of days still open to be filled in
 * (or use the quick picks), then mark them all Available or Not available in one go. The days are then locked, as
 * they are when a whole month is submitted. The server re-checks every day, so this is convenience, not security.
 */
export function MonthSelect({ title, anchor, weekdays, days }: { title: string; anchor: string; weekdays: string[]; days: MonthDay[] }) {
  const [state, action] = useFormState<SubmitState, FormData>(setSelectedDays, {});
  const open = days.filter((d) => d.selectable);
  const [picked, setPicked] = useState<string[]>([]);
  const pick = (f: (d: MonthDay) => boolean) => setPicked(open.filter(f).map((d) => d.ymd));
  const toggle = (ymd: string, on: boolean) => setPicked((cur) => (on ? [...cur, ymd] : cur.filter((x) => x !== ymd)));

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="anchor" value={anchor} />

      {open.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Choose days">
          <span className="text-sm font-medium">Select days:</span>
          <button type="button" className="btn-sm" onClick={() => pick(() => true)}>All open days</button>
          <button type="button" className="btn-sm" onClick={() => pick((d) => !d.weekend)}>Weekdays</button>
          <button type="button" className="btn-sm" onClick={() => pick((d) => d.weekend)}>Weekends</button>
          <button type="button" className="btn-sm" onClick={() => setPicked([])}>Clear selection</button>
        </div>
      ) : (
        <p className="text-sm text-ink-muted">Every day you can enter in this month has been submitted.</p>
      )}

      <div role="group" aria-label={title} className="overflow-hidden rounded-lg border border-line bg-surface-raised">
        <div className="grid grid-cols-7 border-b border-line bg-brand-soft text-center text-xs font-semibold">
          {weekdays.map((w) => <div key={w} className="py-2">{w}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d) => {
            const m = STATUS_META[d.status];
            const on = picked.includes(d.ymd);
            const base = `relative min-h-20 border-b border-r border-line p-1 text-xs ${d.inMonth ? "" : "bg-surface text-ink-muted"} ${d.isToday ? "ring-2 ring-inset ring-brand" : ""}`;
            const body = (
              <>
                <span className="flex items-center justify-between font-semibold">
                  <span>{d.num}</span>
                  {d.selectable && (
                    <span aria-hidden="true" className={`inline-flex h-5 w-5 items-center justify-center rounded border text-xs ${on ? "border-brand-text bg-brand text-brand-ink" : "border-line bg-white"}`}>{on ? "✓" : ""}</span>
                  )}
                </span>
                {d.inMonth && d.showStatus && (
                  <span className={`mt-1 inline-flex max-w-full items-center gap-0.5 rounded border px-1 py-0.5 ${m.classes}`} title={`${d.label}: ${m.label}`}>
                    <span aria-hidden="true">{m.symbol}</span>
                    <span className="hidden truncate sm:inline">{m.label}</span>
                    <span className="sr-only">{m.label}{d.saved ? ", locked" : ""}</span>
                  </span>
                )}
              </>
            );
            return d.selectable ? (
              <label key={d.ymd} className={`${base} cursor-pointer hover:bg-brand-soft has-[:checked]:bg-brand-soft has-[:checked]:ring-2 has-[:checked]:ring-inset has-[:checked]:ring-brand-text has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ink`}>
                <input type="checkbox" name="day" value={d.ymd} checked={on} onChange={(e) => toggle(d.ymd, e.target.checked)} className="sr-only" />
                {body}
                <span className="sr-only">Select {d.label}</span>
              </label>
            ) : (
              <div key={d.ymd} className={base}>{body}<span className="sr-only">{d.label}</span></div>
            );
          })}
        </div>
      </div>

      {open.length > 0 && (
        <>
          <p className="text-sm" role="status" aria-live="polite"><span className="font-semibold">{picked.length}</span> {picked.length === 1 ? "day" : "days"} selected.</p>
          <p className="rounded border border-warn bg-white p-3 text-sm">
            <span className="font-semibold text-warn">Once saved, the selected days are locked.</span> To change them later you ask an administrator using the Change requests tab.
          </p>
          {state?.error && <p role="alert" className="rounded border border-danger bg-white p-3 text-sm text-danger">{state?.error}</p>}
          <Buttons count={picked.length} />
        </>
      )}
    </form>
  );
}
