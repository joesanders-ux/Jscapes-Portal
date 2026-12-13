-- Votes for Employee of the Month. One vote per person per calendar month (they can change it). Only administrators
-- can read the votes of others; the portal never selects them for anyone else. A person is removed with their account.
CREATE TABLE employee_of_month_votes (
  month       date NOT NULL CHECK (extract(day FROM month) = 1),
  voter_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  nominee_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  reason      text NOT NULL DEFAULT '' CHECK (length(reason) <= 300),
  voted_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (month, voter_id),
  CHECK (voter_id <> nominee_id)
);
CREATE INDEX employee_of_month_votes_nominee_idx ON employee_of_month_votes (month, nominee_id);
