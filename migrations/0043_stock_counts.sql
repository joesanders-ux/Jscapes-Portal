-- Stock take history. Every time an administrator adds an item or sets its quantity, the count is recorded with the date,
-- so the Stock report can work out how much was used between one count and the next:
--   used = count at the start + received in between - count at the end.
-- Counts from before this existed are not known, so each current item starts with one 'baseline' count (its quantity as last
-- updated). Usage can be reported from the second count onwards.
CREATE TABLE stock_counts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id     uuid NOT NULL REFERENCES stock_items (id) ON DELETE CASCADE,
  quantity    numeric(10, 2) NOT NULL CHECK (quantity >= 0),
  kind        text NOT NULL CHECK (kind IN ('baseline', 'initial', 'count')),
  counted_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  counted_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stock_counts_item_idx ON stock_counts (item_id, counted_at DESC);

INSERT INTO stock_counts (item_id, quantity, kind, counted_by, counted_at)
SELECT id, quantity, 'baseline', updated_by, updated_at FROM stock_items;
