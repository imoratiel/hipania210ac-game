-- Adds game_epoch_timestamp to world_state for clock-based turn calculation.
-- The engine falls back to current_turn + 1 when this is NULL (pre-migration).
ALTER TABLE world_state
    ADD COLUMN IF NOT EXISTS game_epoch_timestamp TIMESTAMPTZ DEFAULT NULL;
