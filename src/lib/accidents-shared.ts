/** Who an accident report is about. Shown as text everywhere (never colour alone). */
export const PERSON_TYPES = {
  staff: "Member of staff",
  customer: "Customer",
  public: "Member of the public",
  other: "Someone else",
} as const;
export type PersonType = keyof typeof PERSON_TYPES;
export const isPersonType = (v: unknown): v is PersonType => typeof v === "string" && Object.prototype.hasOwnProperty.call(PERSON_TYPES, v);
