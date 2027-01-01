-- 120: protection for new players
-- Another player (or a bot) cannot attack a new player until the first of these happens:
--   · newbie_protection_years game years have passed since the player started (1 turn = 1 day,
--     365 days a year);
--   · the player holds newbie_protection_max_divisions comarcas;
--   · the player attacks another human player (players.protection_waived).
-- Bots are never protected. See server/src/logic/newbieProtection.js.
BEGIN;

ALTER TABLE players ADD COLUMN IF NOT EXISTS started_turn INTEGER;
ALTER TABLE players ADD COLUMN IF NOT EXISTS protection_waived BOOLEAN NOT NULL DEFAULT FALSE;

-- Existing players: estimate the turn they started from their sign-up time (turns are
-- clock-based: one every turn_duration_seconds)
UPDATE players p
SET started_turn = GREATEST(0,
        ws.current_turn - FLOOR(EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP::timestamp - p.created_at)) / cfg.seconds)::int)
FROM world_state ws,
     (SELECT GREATEST(2, COALESCE(
                 (SELECT NULLIF(value, '')::numeric FROM game_config
                  WHERE "group" = 'gameplay' AND key = 'turn_duration_seconds'), 60)) AS seconds) cfg
WHERE ws.id = 1
  AND p.started_turn IS NULL
  AND p.is_initialized = TRUE
  AND p.created_at IS NOT NULL;

INSERT INTO game_config ("group", key, value) VALUES
    ('gameplay', 'newbie_protection_years', '1'),
    ('gameplay', 'newbie_protection_max_divisions', '2')
ON CONFLICT ("group", key) DO NOTHING;

INSERT INTO schema_migrations (script_name)
VALUES ('120_newbie_protection.sql') ON CONFLICT DO NOTHING;

COMMIT;
