-- Van Compliance: a tyre pressure box on each check, and a warranty section for each vehicle.
ALTER TABLE van_checks ADD COLUMN tyre_pressure text NOT NULL DEFAULT '';

-- The warranty's end date is stored with the other key dates (kind 'warranty') so it gets the same status, 30 and 14 day reminders and calendar entry.
ALTER TABLE van_dates DROP CONSTRAINT van_dates_kind_check;
ALTER TABLE van_dates ADD CONSTRAINT van_dates_kind_check CHECK (kind IN ('road_tax', 'mot', 'service', 'insurance', 'warranty'));
ALTER TABLE van_date_reminders DROP CONSTRAINT van_date_reminders_kind_check;
ALTER TABLE van_date_reminders ADD CONSTRAINT van_date_reminders_kind_check CHECK (kind IN ('road_tax', 'mot', 'service', 'insurance', 'warranty'));

-- The rest of the warranty details.
CREATE TABLE van_warranty (
  van_id      uuid PRIMARY KEY REFERENCES vans (id) ON DELETE CASCADE,
  provider    text NOT NULL DEFAULT '',
  reference   text NOT NULL DEFAULT '',
  start_date  date,
  details     text NOT NULL DEFAULT '',
  updated_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
