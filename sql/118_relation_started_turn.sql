-- 118: player_relations.started_turn — game turn in which a relation became active
-- The diplomacy panel shows how long a treaty has existed in game time (years, months,
-- days). started_at is wall-clock time, so it cannot be turned into game time reliably
-- once the turn duration changes. RelationModel.activate / createActive set this column
-- from now on; existing active relations are backfilled here.
BEGIN;

ALTER TABLE player_relations ADD COLUMN IF NOT EXISTS started_turn INTEGER;

-- 1. Wars declared by an attack logged the turn in relation_events
UPDATE player_relations pr
SET started_turn = e.turn
FROM (
    SELECT relation_id, MIN(turn_number) AS turn
    FROM relation_events
    WHERE event_type IN ('accepted', 'declared_by_attack') AND turn_number IS NOT NULL
    GROUP BY relation_id
) e
WHERE pr.relation_id = e.relation_id
  AND pr.started_turn IS NULL
  AND pr.started_at IS NOT NULL;

-- 2. The rest: estimate from the wall clock (turns are clock-based: one turn every
--    turn_duration_seconds)
UPDATE player_relations pr
SET started_turn = GREATEST(0,
        ws.current_turn - FLOOR(EXTRACT(EPOCH FROM (NOW() - pr.started_at)) / cfg.seconds)::int)
FROM world_state ws,
     (SELECT GREATEST(2, COALESCE(
                 (SELECT NULLIF(value, '')::numeric FROM game_config
                  WHERE "group" = 'gameplay' AND key = 'turn_duration_seconds'), 60)) AS seconds) cfg
WHERE ws.id = 1
  AND pr.started_turn IS NULL
  AND pr.started_at IS NOT NULL;

INSERT INTO schema_migrations (script_name)
VALUES ('118_relation_started_turn.sql') ON CONFLICT DO NOTHING;

COMMIT;
