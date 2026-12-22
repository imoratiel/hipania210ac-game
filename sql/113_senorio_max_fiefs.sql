-- 113_senorio_max_fiefs.sql
-- The Señorío rank (level_order = 2) requires min_fiefs_required = 50, but
-- max_fiefs_limit was NULL and the code fell back to 40, so a comarca could
-- never be proclaimed by hand (min > max). Set an explicit maximum of 100
-- (the threshold of the next rank) for every culture.
-- Only rows still NULL are touched, so a value set by hand is kept.

BEGIN;

UPDATE noble_ranks
SET    max_fiefs_limit = 100
WHERE  level_order = 2
  AND  max_fiefs_limit IS NULL;

INSERT INTO schema_migrations (script_name)
VALUES ('113_senorio_max_fiefs.sql') ON CONFLICT DO NOTHING;

COMMIT;
