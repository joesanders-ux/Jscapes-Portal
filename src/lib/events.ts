// The types an administrator can choose when adding an event by hand (the database only allows these).
export const EVENT_TYPES = ["management", "social", "meeting", "birthday"] as const;
// "task" (admin jobs) and "reminder" (reminders for everyone, and van dates) only come from the repeating reminders in
// src/lib/reminders.ts; they are never saved as events.
export type EventType = (typeof EVENT_TYPES)[number] | "task" | "reminder";

// Each type has a text label AND a distinct symbol, so colour is never the only cue.
export const EVENT_META: Record<EventType, { label: string; symbol: string; bg: string; text: string }> = {
  management: { label: "Management", symbol: "■", bg: "bg-ev-management", text: "text-ev-management" },
  social: { label: "Social", symbol: "●", bg: "bg-ev-social", text: "text-ev-social" },
  meeting: { label: "Meeting", symbol: "▲", bg: "bg-ev-meeting", text: "text-ev-meeting" },
  birthday: { label: "Birthday", symbol: "◆", bg: "bg-ev-birthday", text: "text-ev-birthday" },
  task: { label: "Admin task", symbol: "★", bg: "bg-ev-task", text: "text-ev-task" },
  reminder: { label: "Reminder", symbol: "✚", bg: "bg-ev-reminder", text: "text-ev-reminder" },
};

/** Types shown in the legend: administrators see them all, everyone else does not see Admin task. */
export const legendTypes = (isAdmin: boolean): EventType[] => [...EVENT_TYPES, ...(isAdmin ? (["task"] as const) : []), "reminder"];

export type CalendarEvent = {
  id: string;
  title: string;
  type: EventType;
  event_date: string;
  start_time: string | null;
  meeting_url: string | null;
  notes: string;
  /** True for repeating reminders worked out from rules (they are not saved events, so they cannot be deleted). */
  generated?: boolean;
};

export const fmtTime = (t: string | null) => (t ? t.slice(0, 5) : "All day");
