-- 122: one more field army at every noble rank (2,3,4,6,8,10 → 3,4,5,7,9,11)
-- A realm can keep a reserve at its capital, where recruits gather, while two armies
-- campaign. Same for players and bots. Explicit values, so it can run again safely.
BEGIN;

UPDATE noble_ranks SET army_limit = 3  WHERE level_order = 1;
UPDATE noble_ranks SET army_limit = 4  WHERE level_order = 2;
UPDATE noble_ranks SET army_limit = 5  WHERE level_order = 3;
UPDATE noble_ranks SET army_limit = 7  WHERE level_order = 4;
UPDATE noble_ranks SET army_limit = 9  WHERE level_order = 5;
UPDATE noble_ranks SET army_limit = 11 WHERE level_order = 6;

ALTER TABLE noble_ranks ALTER COLUMN army_limit SET DEFAULT 3;

INSERT INTO schema_migrations (script_name)
VALUES ('122_army_limit_plus_one.sql') ON CONFLICT DO NOTHING;

COMMIT;
