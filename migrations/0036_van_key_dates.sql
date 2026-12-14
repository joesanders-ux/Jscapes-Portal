-- Van Compliance: each vehicle's four key dates (road tax, MOT, service, insurance), with optional reminders.
-- A reminder is sent to the active admins 30 days and again 14 days before a date. van_date_reminders records which
-- reminders have been sent for which due date, so each one is sent once, and a new due date starts afresh.
CREATE TABLE van_dates (
  van_id      uuid NOT NULL REFERENCES vans (id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('road_tax', 'mot', 'service', 'insurance')),
  due_date    date,
  reminders   boolean NOT NULL DEFAULT true,
  updated_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (van_id, kind)
);

CREATE TABLE van_date_reminders (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  van_id       uuid NOT NULL REFERENCES vans (id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('road_tax', 'mot', 'service', 'insurance')),
  due_date     date NOT NULL,
  days_before  integer NOT NULL CHECK (days_before IN (30, 14)),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (van_id, kind, due_date, days_before)
);
