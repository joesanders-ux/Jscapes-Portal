-- Faulty equipment: anyone signed in can report a fault; admins mark it fixed.
-- A fault stays on record after it is fixed (resolved_at is set), so there is a history of what went wrong.
CREATE TABLE equipment_faults (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- CASCADE: deleting an item (admin only, confirmed) removes its faults along with it, like its checks.
  equipment_id    uuid NOT NULL REFERENCES equipment (id) ON DELETE CASCADE,
  description     text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 2000),
  reported_by     uuid REFERENCES users (id) ON DELETE SET NULL,
  reported_at     timestamptz NOT NULL DEFAULT now(),
  resolved_at     timestamptz,
  resolved_by     uuid REFERENCES users (id) ON DELETE SET NULL,
  resolution_note text NOT NULL DEFAULT '',
  -- A fix is recorded with a time; the person can be empty if their account was later removed.
  CONSTRAINT equipment_fault_resolved_pair CHECK (resolved_by IS NULL OR resolved_at IS NOT NULL)
);
CREATE INDEX equipment_faults_open_idx ON equipment_faults (equipment_id) WHERE resolved_at IS NULL;
CREATE INDEX equipment_faults_reported_idx ON equipment_faults (reported_at DESC);
