-- Stock: a list of items with how many are in stock, and order requests from the team that administrators work through.
CREATE TABLE stock_items (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  category    text NOT NULL DEFAULT '' CHECK (length(category) <= 60),
  unit        text NOT NULL DEFAULT '' CHECK (length(unit) <= 30),
  quantity    numeric(10, 2) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  notes       text NOT NULL DEFAULT '' CHECK (length(notes) <= 300),
  updated_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX stock_items_name_key ON stock_items (lower(btrim(name)));

-- An order request is for a listed item (item_id) or something not on the list (item_name only). The name is always
-- copied onto the request so it still reads correctly if the item is later removed from the list.
CREATE TABLE stock_orders (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id       uuid REFERENCES stock_items (id) ON DELETE SET NULL,
  item_name     text NOT NULL CHECK (length(btrim(item_name)) BETWEEN 1 AND 100),
  quantity      numeric(10, 2) NOT NULL CHECK (quantity > 0),
  note          text NOT NULL DEFAULT '' CHECK (length(note) <= 300),
  status        text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'ordered', 'received', 'cancelled')),
  requested_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  requested_at  timestamptz NOT NULL DEFAULT now(),
  status_by     uuid REFERENCES users (id) ON DELETE SET NULL,
  status_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stock_orders_status_idx ON stock_orders (status, requested_at DESC);
