-- 124_fief_origin_division.sql
-- A conquered fief leaves its comarca but remembers it: when the lord of that comarca
-- takes the fief back, it returns to the comarca (executeFiefConquest).
-- Fiefs conquered before this script have no memory of their old comarca.

BEGIN;

ALTER TABLE territory_details
    ADD COLUMN IF NOT EXISTS origin_division_id INTEGER
        REFERENCES political_divisions(id) ON DELETE SET NULL;

COMMENT ON COLUMN territory_details.origin_division_id IS
    'Comarca the fief belonged to before being conquered; restored when the lord of that comarca retakes it';

INSERT INTO schema_migrations (script_name)
VALUES ('124_fief_origin_division.sql') ON CONFLICT DO NOTHING;

COMMIT;
