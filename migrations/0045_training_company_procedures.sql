-- SOP & Training gets a fourth section, "Company Procedures" (key 'procedures').
ALTER TABLE training_items DROP CONSTRAINT training_items_section_check;
ALTER TABLE training_items ADD CONSTRAINT training_items_section_check CHECK (section IN ('ghl', 'servicem8', 'portal', 'procedures'));
