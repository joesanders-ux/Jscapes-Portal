-- Manager dashboard: one count per figure per day.
--   reviews, calls, messages, emails        entered by hand by an administrator
--   appointments, visits                    filled in from ServiceM8 when it is connected (otherwise entered by hand too)
-- A day with no row means "nothing recorded"; a row with 0 means "recorded as none".
CREATE TABLE manager_metric_days (
  metric      text NOT NULL CHECK (metric IN ('reviews', 'calls', 'messages', 'emails', 'appointments', 'visits')),
  day         date NOT NULL,
  count       integer NOT NULL CHECK (count BETWEEN 0 AND 100000),
  source      text NOT NULL CHECK (source IN ('manual', 'servicem8')),
  updated_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (metric, day)
);
CREATE INDEX manager_metric_days_day_idx ON manager_metric_days (day);

-- When an outside system (ServiceM8) was last asked for its figures, and what went wrong if it failed.
CREATE TABLE integration_sync (
  name             text PRIMARY KEY,
  last_attempt_at  timestamptz,
  last_success_at  timestamptz,
  last_error       text NOT NULL DEFAULT ''
);
