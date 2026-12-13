-- "Enquiries received" replaces "Messages received" on the Manager Dashboard. Old "messages" rows are kept (nothing is
-- deleted); they are simply no longer shown.
ALTER TABLE manager_metric_days DROP CONSTRAINT manager_metric_days_metric_check;
ALTER TABLE manager_metric_days ADD CONSTRAINT manager_metric_days_metric_check
  CHECK (metric IN ('reviews', 'calls', 'messages', 'enquiries', 'emails', 'appointments', 'visits'));
