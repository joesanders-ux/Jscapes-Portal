-- Appointments can now come from GoHighLevel ("ghl") as well as ServiceM8 or hand entry.
ALTER TABLE manager_metric_days DROP CONSTRAINT manager_metric_days_source_check;
ALTER TABLE manager_metric_days ADD CONSTRAINT manager_metric_days_source_check CHECK (source IN ('manual', 'servicem8', 'ghl'));
