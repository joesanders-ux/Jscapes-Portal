-- A longer written feedback note from an admin to the Employee of the Month, shown with their name on the dashboard.
ALTER TABLE employee_of_month ADD COLUMN feedback text NOT NULL DEFAULT '' CHECK (length(feedback) <= 600);
