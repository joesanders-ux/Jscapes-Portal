/** Who an accident report is about. Shown as text everywhere (never colour alone). */
export const PERSON_TYPES = {
  staff: "Member of staff",
  customer: "Customer",
  public: "Member of the public",
  other: "Someone else",
} as const;
export type PersonType = keyof typeof PERSON_TYPES;
export const isPersonType = (v: unknown): v is PersonType => typeof v === "string" && Object.prototype.hasOwnProperty.call(PERSON_TYPES, v);

/** The answers to "Was anyone injured?". "injury" is the only one that means someone was hurt. */
export const OUTCOMES = {
  injury: "Yes, someone was injured",
  near_miss: "No, it was a near miss",
  damage_only: "No, damage only",
} as const;
export type Outcome = keyof typeof OUTCOMES;
export const isOutcome = (v: unknown): v is Outcome => typeof v === "string" && Object.prototype.hasOwnProperty.call(OUTCOMES, v);

/** Who the report is made for. */
export const REPORTED_FOR = { self: "Myself", other: "Someone else" } as const;
export type ReportedFor = keyof typeof REPORTED_FOR;
export const isReportedFor = (v: unknown): v is ReportedFor => typeof v === "string" && Object.prototype.hasOwnProperty.call(REPORTED_FOR, v);

/** The version of the form a new report is saved with (see migration 0033). */
export const FORM_VERSION = 2;
