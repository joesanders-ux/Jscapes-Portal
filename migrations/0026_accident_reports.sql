-- Accident reports: anyone signed in can report an accident or near miss; admins are notified and mark each report as reviewed.
-- A report is never deleted from the portal, so there is always a record. Times are stored as real instants and shown in London time.
CREATE TABLE accident_reports (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at        timestamptz NOT NULL,
  location           text NOT NULL CHECK (length(btrim(location)) BETWEEN 1 AND 200),
  person_name        text NOT NULL CHECK (length(btrim(person_name)) BETWEEN 1 AND 120),
  person_type        text NOT NULL CHECK (person_type IN ('staff', 'customer', 'public', 'other')),
  description        text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 3000),
  injured            boolean NOT NULL DEFAULT false,
  injury_details     text NOT NULL DEFAULT '' CHECK (length(injury_details) <= 2000),
  treatment          text NOT NULL DEFAULT '' CHECK (length(treatment) <= 2000),
  emergency_services boolean NOT NULL DEFAULT false,
  witnesses          text NOT NULL DEFAULT '' CHECK (length(witnesses) <= 1000),
  reported_by        uuid REFERENCES users (id) ON DELETE SET NULL,
  reported_at        timestamptz NOT NULL DEFAULT now(),
  reviewed_at        timestamptz,
  reviewed_by        uuid REFERENCES users (id) ON DELETE SET NULL,
  review_note        text NOT NULL DEFAULT '' CHECK (length(review_note) <= 1000)
);
CREATE INDEX accident_reports_occurred_idx ON accident_reports (occurred_at DESC);
CREATE INDEX accident_reports_unreviewed_idx ON accident_reports (reported_at) WHERE reviewed_at IS NULL;
CREATE INDEX accident_reports_reporter_idx ON accident_reports (reported_by);
