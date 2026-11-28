-- Lets an admin take a staff member off the timesheet (for example someone who is never paid by the hour)
-- without deactivating their account. Hours already saved are kept, and still show for the periods they were worked in.
ALTER TABLE users ADD COLUMN timesheet_hidden boolean NOT NULL DEFAULT false;
