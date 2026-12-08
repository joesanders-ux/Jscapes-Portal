-- Health and Safety documents are grouped into categories (for example Weeding, Properties). The category is free text
-- chosen by an admin when uploading; existing documents go under "General" until an admin changes it.
ALTER TABLE health_safety_documents
  ADD COLUMN category text NOT NULL DEFAULT 'General' CHECK (length(btrim(category)) BETWEEN 1 AND 60);
