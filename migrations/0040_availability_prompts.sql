-- Prompts sent to people who have not entered next month's availability. One row per person, per month, per stage
-- ('start' from the 1st, 'due_soon' from the 10th, 'overdue' from the 16th), so each prompt is sent once.
CREATE TABLE availability_prompts (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  month     date NOT NULL,
  stage     text NOT NULL CHECK (stage IN ('start', 'due_soon', 'overdue')),
  sent_at   timestamptz NOT NULL DEFAULT now(),
  emailed   boolean NOT NULL DEFAULT false,
  UNIQUE (user_id, month, stage)
);
