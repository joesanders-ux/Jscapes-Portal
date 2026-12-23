-- Stock now has four categories, each with its own tab: Disposables, Raw Materials, PPE, Equipment consumables.
-- Items whose free-text category already matches one of them (ignoring capital letters and a plural s) are tidied to the exact name.
-- Anything else is left exactly as it was: it shows under an "Other" tab until an administrator chooses a category with Edit.
UPDATE stock_items SET category = 'Disposables'            WHERE lower(btrim(category)) IN ('disposable', 'disposables');
UPDATE stock_items SET category = 'Raw Materials'          WHERE lower(btrim(category)) IN ('raw material', 'raw materials');
UPDATE stock_items SET category = 'PPE'                    WHERE lower(btrim(category)) = 'ppe';
UPDATE stock_items SET category = 'Equipment consumables' WHERE lower(btrim(category)) IN ('equipment consumable', 'equipment consumables');
