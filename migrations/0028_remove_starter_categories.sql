-- The starter categories "Health and Safety" and "Weeding" are taken off the category list at the owner's request.
-- Only the list entries are removed. No document is changed or deleted: if a document is still in either category,
-- that category keeps showing (a category is shown when it is in the list or any document uses it) until it is moved.
DELETE FROM health_safety_categories WHERE lower(name) IN ('health and safety', 'weeding');
