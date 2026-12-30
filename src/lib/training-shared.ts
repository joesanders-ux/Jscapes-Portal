// Shared by the server and the browser.
export const TRAINING_SECTIONS = [
  { key: "ghl", label: "GHL" },
  { key: "servicem8", label: "ServiceM8" },
  { key: "portal", label: "Portal" },
  { key: "procedures", label: "Company Procedures" },
  { key: "brochures", label: "Brochures" },
] as const;
export type TrainingSection = (typeof TRAINING_SECTIONS)[number]["key"];
export const isSection = (v: unknown): v is TrainingSection => TRAINING_SECTIONS.some((s) => s.key === v);

export type TrainingKind = "video" | "link" | "document";

export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const MAX_DOC_BYTES = 50 * 1024 * 1024;

export const VIDEO_ACCEPT = ".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime";
export const DOC_ACCEPT = ".pdf,.docx,.pptx,.xlsx";

export function fmtSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
