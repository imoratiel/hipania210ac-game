-- 116: session revocation and test accounts
-- session_version: every JWT carries the value it was issued with; bumping it (logout,
-- block, delete, role change) invalidates every open session of that player at once.
-- is_test_account: accounts an administrator may enter through "Entrar como".
BEGIN;

ALTER TABLE players ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN IF NOT EXISTS is_test_account BOOLEAN NOT NULL DEFAULT FALSE;

INSERT INTO schema_migrations (script_name)
VALUES ('116_session_version_test_accounts.sql') ON CONFLICT DO NOTHING;

COMMIT;
