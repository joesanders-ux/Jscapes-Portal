-- PA6 Weed Spraying Logbook: one row per spraying job, kept as a record of pesticide use (who, when, where, what, how much,
-- and the conditions). Entries are made by anyone signed in, in their own name; the operator is taken from the session.
CREATE TABLE spray_logs (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sprayed_on       date NOT NULL,
  start_time       time NOT NULL,
  operator_id      uuid REFERENCES users (id) ON DELETE SET NULL,
  operator_name    text NOT NULL CHECK (length(btrim(operator_name)) BETWEEN 1 AND 120),
  certificate_no   text NOT NULL DEFAULT '' CHECK (length(certificate_no) <= 40),
  site             text NOT NULL CHECK (length(btrim(site)) BETWEEN 1 AND 150),
  target           text NOT NULL CHECK (length(btrim(target)) BETWEEN 1 AND 150),
  area_m2          numeric(12, 2) NOT NULL CHECK (area_m2 > 0),
  product          text NOT NULL CHECK (length(btrim(product)) BETWEEN 1 AND 100),
  mapp_number      text NOT NULL DEFAULT '' CHECK (length(mapp_number) <= 30),
  dose_rate        text NOT NULL CHECK (length(btrim(dose_rate)) BETWEEN 1 AND 100),
  amount_used      numeric(10, 2) NOT NULL CHECK (amount_used > 0),
  amount_unit      text NOT NULL CHECK (amount_unit IN ('ml', 'L', 'g', 'kg')),
  water_litres     numeric(10, 2) CHECK (water_litres IS NULL OR water_litres > 0),
  equipment        text NOT NULL CHECK (length(btrim(equipment)) BETWEEN 1 AND 60),
  wind             text NOT NULL CHECK (wind IN ('calm', 'light', 'moderate', 'strong')),
  temperature_c    integer CHECK (temperature_c IS NULL OR temperature_c BETWEEN -30 AND 50),
  dry_conditions   boolean NOT NULL,
  near_water       boolean NOT NULL,
  ppe_worn         boolean NOT NULL,
  signs_displayed  boolean NOT NULL,
  notes            text NOT NULL DEFAULT '' CHECK (length(notes) <= 1500),
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX spray_logs_day_idx ON spray_logs (sprayed_on DESC, start_time DESC);
CREATE INDEX spray_logs_operator_idx ON spray_logs (operator_id);
