-- The list of Health and Safety categories, so a category can exist before it has any documents. Documents still store
-- their category as text (migration 0024); a category is shown if it is in this list or any document uses it.
CREATE TABLE health_safety_categories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX health_safety_categories_name_idx ON health_safety_categories (lower(name));

-- Starting categories (admins can add more or remove empty ones).
INSERT INTO health_safety_categories (name) VALUES ('General'), ('Health and Safety'), ('Weeding'), ('Properties');
