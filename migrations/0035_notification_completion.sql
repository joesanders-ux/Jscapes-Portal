-- Notifications are no longer dismissed with "Mark as read". A notification that is about something to do
-- (needs_action) is completed only when that thing is done: a fault fixed, an accident reviewed, an availability
-- request decided, the Employee of the Month chosen. Any other notification is completed when it is opened.
-- read_at now means "completed at". Completed ones stay in the list, with a green tick, for 24 hours.
ALTER TABLE notifications ADD COLUMN needs_action boolean NOT NULL DEFAULT false;

-- Notifications still open when this was added.
UPDATE notifications n SET needs_action = true
 WHERE n.read_at IS NULL
   AND ( n.link IN ('/accidents', '/#employee-of-month')
      OR (n.link = '/equipment' AND n.ref_id IS NOT NULL)
      OR (n.link = '/availability?tab=requests' AND EXISTS (SELECT 1 FROM users u WHERE u.id = n.user_id AND u.role = 'admin')) );
