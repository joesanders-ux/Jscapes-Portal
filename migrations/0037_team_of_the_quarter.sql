-- "Employee of the Month" becomes "Team of the Quarter": an admin chooses a team (one or more people, with an optional team
-- name) for each calendar quarter, with a reason and a feedback note, shown on the main dashboard to everyone.
-- Staff voting is removed. The old Employee of the Month table is left in place, untouched, as a record; nothing reads it now.
CREATE TABLE team_of_quarter (
  quarter    date PRIMARY KEY CHECK (extract(day FROM quarter) = 1 AND extract(month FROM quarter) IN (1, 4, 7, 10)),
  team_name  text NOT NULL DEFAULT '' CHECK (length(team_name) <= 80),
  message    text NOT NULL DEFAULT '' CHECK (length(message) <= 300),
  feedback   text NOT NULL DEFAULT '' CHECK (length(feedback) <= 600),
  set_by     uuid REFERENCES users (id) ON DELETE SET NULL,
  set_at     timestamptz NOT NULL DEFAULT now()
);

-- The names are copied onto the rows so the record still reads correctly if an account is later removed.
CREATE TABLE team_of_quarter_members (
  quarter   date NOT NULL REFERENCES team_of_quarter (quarter) ON DELETE CASCADE,
  position  integer NOT NULL,
  user_id   uuid REFERENCES users (id) ON DELETE SET NULL,
  name      text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  PRIMARY KEY (quarter, position)
);

-- Voting is gone: the votes (which only administrators could see) are deleted, and the "someone voted" notifications with them.
DROP TABLE employee_of_month_votes;
DELETE FROM notifications WHERE link = '/#employee-of-month';
