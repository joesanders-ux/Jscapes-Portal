-- SOP & Training gets a fifth section, "Brochures" (key 'brochures').
ALTER TABLE training_items DROP CONSTRAINT training_items_section_check;
ALTER TABLE training_items ADD CONSTRAINT training_items_section_check CHECK (section IN ('ghl', 'servicem8', 'portal', 'procedures', 'brochures'));
