-- 117: clean up characters that died without leaving the map
-- Executions, deaths during a capture attempt and devotio set health = 0 but kept the
-- character's position, captivity and leader/heir flags, so a dead character could still
-- be seen on the map, captured again, march home, or block the succession.
-- From now on CharacterModel.killCharacter clears all of that; this script repairs the
-- characters that are already dead. Data only, no schema change.
BEGIN;

-- 1. Players whose leader is dead and who have no living leader: promote a successor,
--    in the same order as DynastyService.handleSuccession (living heir, then the adult
--    of highest level, then any living character).
WITH needs AS (
    SELECT DISTINCT d.player_id
    FROM characters d
    WHERE d.health <= 0 AND d.is_main_character = TRUE
      AND NOT EXISTS (SELECT 1 FROM characters l
                      WHERE l.player_id = d.player_id AND l.is_main_character = TRUE AND l.health > 0)
), pick AS (
    SELECT DISTINCT ON (c.player_id) c.id
    FROM characters c
    JOIN needs n ON n.player_id = c.player_id
    WHERE c.health > 0 AND c.is_captive = FALSE
    ORDER BY c.player_id, (c.is_heir AND c.age >= 16) DESC, (c.age >= 16) DESC, c.level DESC, c.age DESC
)
UPDATE characters SET is_main_character = TRUE, is_heir = FALSE
WHERE id IN (SELECT id FROM pick);

-- 2. Players who lost their heir (dead heir, or heir just promoted above) and have no
--    living heir: the adult of highest level becomes heir (CharacterModel.assignBestAsHeir).
WITH needs AS (
    SELECT DISTINCT d.player_id
    FROM characters d
    WHERE d.health <= 0 AND (d.is_heir = TRUE OR d.is_main_character = TRUE)
      AND NOT EXISTS (SELECT 1 FROM characters l
                      WHERE l.player_id = d.player_id AND l.is_heir = TRUE AND l.health > 0)
), pick AS (
    SELECT DISTINCT ON (c.player_id) c.id
    FROM characters c
    JOIN needs n ON n.player_id = c.player_id
    WHERE c.health > 0 AND c.age >= 16 AND c.is_captive = FALSE
      AND c.is_main_character = FALSE AND c.is_heir = FALSE
    ORDER BY c.player_id, c.level DESC
)
UPDATE characters SET is_heir = TRUE
WHERE id IN (SELECT id FROM pick);

-- 3. Pending ransoms for dead characters can no longer be paid
UPDATE ransom_requests rr SET status = 'cancelled', resolved_at = NOW()
FROM characters c
WHERE c.id = rr.character_id AND c.health <= 0 AND rr.status = 'pending';

-- 4. The dead leave the map and every role (same columns as CharacterModel.killCharacter)
UPDATE characters
SET is_captive = FALSE, is_imprisoned = FALSE, imprisoned_at_h3 = NULL,
    captured_by_army_id = NULL, army_id = NULL,
    h3_index = NULL, destination = NULL, transported_by = NULL,
    ransom_amount = NULL, ransom_turns_remaining = NULL,
    is_main_character = FALSE, is_heir = FALSE
WHERE health <= 0;

INSERT INTO schema_migrations (script_name)
VALUES ('117_dead_characters_cleanup.sql') ON CONFLICT DO NOTHING;

COMMIT;
