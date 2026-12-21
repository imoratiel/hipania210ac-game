-- 111_unit_stamina_cost_mult.sql
-- Per-unit fatigue multiplier: each unit pays (terrain movement_cost * STAMINA_COST_PER_HEX * stamina_cost_mult)
-- of stamina per hex. Cavalry tires less, elite and siege a bit more. Default 1.00 keeps current behaviour.

ALTER TABLE unit_types
    ADD COLUMN IF NOT EXISTS stamina_cost_mult NUMERIC(4,2) NOT NULL DEFAULT 1.00;

UPDATE unit_types SET stamina_cost_mult = CASE unit_class
        WHEN 'CAVALRY_1'      THEN 0.50
        WHEN 'CAVALRY_2'      THEN 0.70
        WHEN 'INFANTRY_ELITE' THEN 1.10
        WHEN 'SIEGE'          THEN 1.20
        ELSE 1.00
    END;

COMMENT ON COLUMN unit_types.stamina_cost_mult IS
    'Multiplicador de cansancio por hexágono (1.00 = infantería; <1 se cansa menos)';

INSERT INTO schema_migrations (script_name)
VALUES ('111_unit_stamina_cost_mult.sql')
ON CONFLICT DO NOTHING;
