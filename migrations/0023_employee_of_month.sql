-- Employee of the Month: one row per calendar month, chosen by an admin and shown on the main dashboard to everyone.
-- The name is copied onto the row so the record still reads correctly if the account is later removed.
CREATE TABLE employee_of_month (
  month    date PRIMARY KEY CHECK (extract(day FROM month) = 1),
  user_id  uuid REFERENCES users (id) ON DELETE SET NULL,
  name     text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  message  text NOT NULL DEFAULT '' CHECK (length(message) <= 300),
  set_by   uuid REFERENCES users (id) ON DELETE SET NULL,
  set_at   timestamptz NOT NULL DEFAULT now()
);
