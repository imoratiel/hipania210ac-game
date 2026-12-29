-- 123_consolidate_troop_rows.sql
-- One troops row per (army, unit type).
--
-- Recruiting into an existing army inserted a new row every time, so armies piled up
-- hundreds of rows of the same unit (bots recruit every cycle). Two problems followed:
--   * combat ran several queries per row and took seconds;
--   * merging and transferring update "WHERE army_id AND unit_type_id", which wrote the
--     merged total into EVERY duplicate row, multiplying the army (one bot army reached
--     3 million soldiers: 276 rows of 11,166).
--
-- Repair, per duplicated (army, unit type):
--   * a quantity repeated in several rows and above 100 is the multiplied total of a
--     merge and counts once (bot batches are at most 100 soldiers);
--   * any other row counts in full;
--   * experience, morale and stamina are the weighted average; force_rest if any row had it.
-- Then a unique index keeps it that way (the code now merges on conflict).

BEGIN;

CREATE TEMP TABLE troop_fix ON COMMIT DROP AS
WITH dup AS (
    SELECT army_id, unit_type_id
    FROM troops
    GROUP BY army_id, unit_type_id
    HAVING COUNT(*) > 1
),
vals AS (
    SELECT t.army_id, t.unit_type_id, t.quantity,
           COUNT(*)                         AS n,
           CASE WHEN COUNT(*) > 1 AND t.quantity > 100 THEN 1 ELSE COUNT(*) END AS kept_rows,
           AVG(t.experience)                AS experience,
           AVG(t.morale)                    AS morale,
           AVG(t.stamina)                   AS stamina,
           BOOL_OR(t.force_rest)            AS force_rest,
           MIN(t.last_fed_turn)             AS last_fed_turn,
           MIN(t.troop_id)                  AS first_id
    FROM troops t
    JOIN dup d ON d.army_id = t.army_id AND d.unit_type_id = t.unit_type_id
    GROUP BY t.army_id, t.unit_type_id, t.quantity
)
SELECT army_id, unit_type_id,
       SUM(quantity * n)::bigint                                    AS old_quantity,
       SUM(quantity * kept_rows)::int                               AS quantity,
       ROUND(SUM(experience * quantity * kept_rows) / NULLIF(SUM(quantity * kept_rows), 0), 2) AS experience,
       ROUND(SUM(morale     * quantity * kept_rows) / NULLIF(SUM(quantity * kept_rows), 0), 2) AS morale,
       ROUND(SUM(stamina    * quantity * kept_rows) / NULLIF(SUM(quantity * kept_rows), 0), 2) AS stamina,
       BOOL_OR(force_rest)                                          AS force_rest,
       MIN(last_fed_turn)                                           AS last_fed_turn,
       MIN(first_id)                                                AS keep_id
FROM vals
GROUP BY army_id, unit_type_id;

-- Report: armies whose soldier count changes (the multiplied ones)
SELECT f.army_id, a.name, a.player_id, f.unit_type_id, f.old_quantity, f.quantity AS new_quantity
FROM troop_fix f
JOIN armies a ON a.army_id = f.army_id
WHERE f.old_quantity <> f.quantity
ORDER BY f.old_quantity - f.quantity DESC;

UPDATE troops t
SET quantity      = f.quantity,
    experience    = COALESCE(f.experience, t.experience),
    morale        = COALESCE(f.morale,     t.morale),
    stamina       = COALESCE(f.stamina,    t.stamina),
    force_rest    = f.force_rest,
    last_fed_turn = f.last_fed_turn
FROM troop_fix f
WHERE t.troop_id = f.keep_id;

DELETE FROM troops t
USING troop_fix f
WHERE t.army_id = f.army_id
  AND t.unit_type_id = f.unit_type_id
  AND t.troop_id <> f.keep_id;

CREATE UNIQUE INDEX IF NOT EXISTS troops_army_unit_uidx ON troops (army_id, unit_type_id);

INSERT INTO schema_migrations (script_name)
VALUES ('123_consolidate_troop_rows.sql') ON CONFLICT DO NOTHING;

COMMIT;
