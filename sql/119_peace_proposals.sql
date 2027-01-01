-- 119: peace proposals; a war can no longer be broken unilaterally
-- A war now ends only when one side proposes peace and the other accepts it.
-- "paz" is a relation type used only as a proposal: RelationService.accept ends the war
-- and the proposal itself; it never stays active. Bots answer it on their turn.
BEGIN;

INSERT INTO relation_types
    (id, code, name, oath_payer_template, oath_receiver_template,
     tribute_rate, exclusive_payer, exclusive_receiver, creator_cultures,
     breakable_by_payer, breakable_by_receiver)
VALUES
    (9, 'paz', 'Paz', 'Propone la paz a {receiver}', 'Propuesta de paz de {payer}',
     0, FALSE, FALSE, NULL,
     TRUE, TRUE)
ON CONFLICT (code) DO NOTHING;

UPDATE relation_types
SET breakable_by_payer = FALSE, breakable_by_receiver = FALSE
WHERE code = 'guerra';

INSERT INTO schema_migrations (script_name)
VALUES ('119_peace_proposals.sql') ON CONFLICT DO NOTHING;

COMMIT;
