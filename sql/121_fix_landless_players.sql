-- 121: repair realms left in an impossible state by the capital-collapse bug
-- When a capital fell with no own fief next to it (an isolated capital, or the last fief),
-- the succession never ran: the player kept capital_h3 pointing at a fief it no longer
-- owns and, with no fiefs left, was never sent into exile (so it could not refound).
-- Idempotent: only touches rows still in that state.
BEGIN;

-- 1. Fiefs left but the capital belongs to someone else: the most populous fief becomes the capital
UPDATE players p
SET capital_h3 = (
    SELECT m.h3_index
    FROM h3_map m
    LEFT JOIN territory_details td ON td.h3_index = m.h3_index
    WHERE m.player_id = p.player_id
    ORDER BY td.population DESC NULLS LAST
    LIMIT 1
)
WHERE p.capital_h3 IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM h3_map c WHERE c.h3_index = p.capital_h3 AND c.player_id = p.player_id)
  AND EXISTS (SELECT 1 FROM h3_map m WHERE m.player_id = p.player_id);

-- 2. Initialized realm with no fief at all: exile (it can colonize any free hex to start again)
UPDATE players p
SET capital_h3 = NULL, is_exiled = TRUE
WHERE p.is_initialized = TRUE
  AND COALESCE(p.deleted, FALSE) = FALSE
  AND COALESCE(p.is_exiled, FALSE) = FALSE
  AND NOT EXISTS (SELECT 1 FROM h3_map m WHERE m.player_id = p.player_id);

INSERT INTO schema_migrations (script_name)
VALUES ('121_fix_landless_players.sql') ON CONFLICT DO NOTHING;

COMMIT;
