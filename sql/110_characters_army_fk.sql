-- 110: characters.army_id had no foreign key. When an army was deleted (combat, merge,
-- transfer, discharge, bot removal) its commander kept a dangling army_id: hidden on the
-- map, never moving, and unable to join another army.

-- 1. Release commanders whose army no longer exists
UPDATE characters c
SET army_id = NULL
WHERE c.army_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM armies a WHERE a.army_id = c.army_id);

-- 2. Add the foreign key (idempotent)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'characters_army_id_fkey'
          AND conrelid = 'characters'::regclass
    ) THEN
        ALTER TABLE characters
            ADD CONSTRAINT characters_army_id_fkey
            FOREIGN KEY (army_id) REFERENCES armies(army_id) ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_characters_army_id ON characters(army_id) WHERE army_id IS NOT NULL;

INSERT INTO schema_migrations (script_name)
VALUES ('110_characters_army_fk.sql')
ON CONFLICT DO NOTHING;
