-- 115_rename_temple_juno.sql
-- Fix the Roman temple name: "Templo del Juno" → "Templo de Juno".

BEGIN;

UPDATE buildings
SET name = 'Templo de Juno'
WHERE name = 'Templo del Juno';

INSERT INTO schema_migrations (script_name)
VALUES ('115_rename_temple_juno.sql') ON CONFLICT DO NOTHING;

COMMIT;
