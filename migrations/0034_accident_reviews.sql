-- The review of an accident report ("Accidents and reporting review"), completed by an administrator.
-- Signatures are drawn on screen and kept as small PNG images (data URLs). One review per report; reviews are never deleted
-- from the portal. Reports "reviewed" before this change (accident_reports.reviewed_at with an optional note) keep working.
CREATE TABLE accident_reviews (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id           uuid NOT NULL UNIQUE REFERENCES accident_reports (id) ON DELETE CASCADE,
  reviewed_at         timestamptz NOT NULL,
  reviewer_name       text NOT NULL CHECK (length(btrim(reviewer_name)) BETWEEN 1 AND 120),
  discussion          text NOT NULL CHECK (length(btrim(discussion)) BETWEEN 1 AND 5000),
  next_steps          text NOT NULL CHECK (length(btrim(next_steps)) BETWEEN 1 AND 3000),
  actions_required    text NOT NULL CHECK (length(btrim(actions_required)) BETWEEN 1 AND 3000),
  reviewer_signature  text NOT NULL CHECK (reviewer_signature LIKE 'data:image/png;base64,%' AND length(reviewer_signature) <= 200000),
  reviewed_by         uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE accident_review_signatures (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id   uuid NOT NULL REFERENCES accident_reviews (id) ON DELETE CASCADE,
  position    smallint NOT NULL,
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  signature   text NOT NULL CHECK (signature LIKE 'data:image/png;base64,%' AND length(signature) <= 200000),
  UNIQUE (review_id, position)
);
