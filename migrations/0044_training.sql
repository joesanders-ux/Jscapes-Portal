-- SOP & Training: videos, video links and documents, in three sections (GHL, ServiceM8, Portal). Everyone signed in can
-- watch and read; only administrators upload, change and delete. Uploaded files live in file storage (FILES_DIR).
CREATE TABLE training_items (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section            text NOT NULL CHECK (section IN ('ghl', 'servicem8', 'portal')),
  kind               text NOT NULL CHECK (kind IN ('video', 'link', 'document')),
  title              text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 150),
  description        text NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  storage_key        text,
  original_filename  text NOT NULL DEFAULT '',
  content_type       text NOT NULL DEFAULT '',
  size_bytes         bigint NOT NULL DEFAULT 0,
  url                text,
  created_by         uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'link' AND url IS NOT NULL AND storage_key IS NULL) OR (kind <> 'link' AND storage_key IS NOT NULL AND url IS NULL))
);
CREATE INDEX training_items_section_idx ON training_items (section, created_at DESC);
