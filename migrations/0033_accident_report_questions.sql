-- More questions on the accident report form. Reports made before this change keep form_version 1 and show only the
-- answers they actually gave (the new answers are not shown for them as if they had been answered "No").
ALTER TABLE accident_reports
  ADD COLUMN form_version     smallint NOT NULL DEFAULT 1,
  ADD COLUMN reported_for     text CHECK (reported_for IN ('self', 'other')),
  ADD COLUMN public_involved  boolean,
  ADD COLUMN property_damaged boolean,
  ADD COLUMN damage_details   text NOT NULL DEFAULT '' CHECK (length(damage_details) <= 2000),
  ADD COLUMN outcome          text CHECK (outcome IN ('injury', 'near_miss', 'damage_only'));
-- Older reports: injured or not is all that was asked.
UPDATE accident_reports SET outcome = CASE WHEN injured THEN 'injury' ELSE 'near_miss' END;
ALTER TABLE accident_reports ALTER COLUMN outcome SET NOT NULL;
ALTER TABLE accident_reports ADD CONSTRAINT accident_reports_outcome_injured CHECK ((outcome = 'injury') = injured);
