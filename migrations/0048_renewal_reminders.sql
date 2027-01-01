-- Renewal reminders go out 14 days before, 7 days before and on the day itself (they used to be 30 and 14 days before).
-- Reminders already sent under the old schedule are kept.
ALTER TABLE van_date_reminders DROP CONSTRAINT van_date_reminders_days_before_check;
ALTER TABLE van_date_reminders ADD CONSTRAINT van_date_reminders_days_before_check CHECK (days_before IN (30, 14, 7, 0));

-- Which reminders have been sent for the yearly renewals on the Calendar (ICO registration, insurance renewal),
-- so each is sent once. The notification itself points back at this row through notifications.ref_id.
CREATE TABLE renewal_reminders (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_key     text NOT NULL,
  due_date     date NOT NULL,
  days_before  integer NOT NULL CHECK (days_before IN (14, 7, 0)),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (rule_key, due_date, days_before)
);
