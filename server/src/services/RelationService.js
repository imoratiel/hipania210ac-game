'use strict';

// ── Mensajes épicos de diplomacia ────────────────────────────────────────────
const _DIP_MSG = {
    propose: {
        devotio:      ({ from }) => `El guerrero ${from} se arrodilla ante vuestra presencia y os ofrece el sagrado juramento de Devotio. Su espada, su vida y su honor serían vuestros. Medita bien la respuesta: un devoto es una responsabilidad ante los dioses.`,
        clientela:    ({ from }) => `El clan ${from} llega humildemente a vuestras puertas solicitando protección. A cambio, cedería el 10% de sus ingresos como señal de vasallaje. Los dioses observan si honraréis este vínculo.`,
        hospitium:    ({ from }) => `El clan ${from} os tiende la mano en señal de hospitalidad y amistad entre pueblos. El Hospitium no exige tributo ni obediencia — solo respeto mutuo y libre paso entre nuestros territorios.`,
        rehenes:      ({ from }) => `El clan ${from} propone entregar rehenes en garantía de su lealtad. Aceptar supone asumir la custodia de sus hijos. Rechazar puede interpretarse como desconfianza abierta.`,
        mercenariado: ({ from, months, pay }) => `El clan ${from} os ofrece sus lanzas a cambio de oro. El contrato propuesto dura ${months} meses a razón de ${Number(pay || 0).toLocaleString('es-ES')} de oro mensual. Las guerras se ganan con acero, pero también con plata.`,
        alianza:      ({ from }) => `El clan ${from} propone sellar una alianza entre vuestros pueblos. Unidos, podríais hacer temblar a vuestros enemigos comunes. La propuesta merece deliberación.`,
        tributo:      ({ from, rate, months }) => `El jefe del clan ${from} exige un tributo del ${rate}% de vuestros ingresos durante ${months} meses. Debéis meditar detenidamente vuestra respuesta, pues una negativa puede ser entendida como una declaración de guerra.`,
        guerra:       ({ from }) => `El clan ${from} os declara la guerra formalmente. Las fronteras ya no son seguras. Preparad vuestras defensas y encomendaos a vuestros dioses.`,
        paz:          ({ from }) => `El clan ${from} os ofrece la paz. Si la aceptáis, la guerra entre vuestros pueblos terminará. Respondedle en Propuestas.`,
        _default:     ({ from, typeName }) => `El clan ${from} os propone un tratado de ${typeName}. Revisad la propuesta y responded con sabiduría.`,
    },
    propose_confirm: {
        paz:      ({ to }) => `Vuestra propuesta de paz ha sido enviada al clan ${to}. La guerra sigue mientras no responda.`,
        _default: ({ to, typeName }) => `Vuestra propuesta de ${typeName} ha sido enviada al clan ${to}. Aguardad su respuesta con paciencia... o con la espada lista.`,
    },
    accept: {
        devotio:      ({ to }) => `El guerrero ${to} ha jurado Devotio ante vuestros dioses y vuestro estandarte. A partir de este momento, su vida es vuestra.`,
        clientela:    ({ to }) => `El clan ${to} acepta vuestra protección y entra bajo vuestro patrocinio. El 10% de sus ingresos fluirá hacia vuestras arcas cada mes.`,
        hospitium:    ({ to }) => `El clan ${to} acoge vuestra mano de amistad. El Hospitium entre vuestros pueblos queda sellado con honor.`,
        rehenes:      ({ to }) => `El clan ${to} acepta entregar rehenes. Su lealtad queda ahora garantizada con sangre.`,
        mercenariado: ({ to, months }) => `El clan ${to} acepta el contrato de mercenariado. Sus lanzas están a vuestro servicio durante ${months} meses.`,
        alianza:      ({ to }) => `El clan ${to} acepta la alianza. Vuestras tropas combatirán codo a codo contra cualquier enemigo común. Que tiemblen vuestros rivales.`,
        tributo:      ({ to, rate, months }) => `El clan ${to} acepta rendir tributo. Durante los próximos ${months} meses, el ${rate}% de sus ingresos fluirá hacia vuestras arcas.`,
        guerra:       ({ to }) => `El clan ${to} acepta el estado de guerra. Que los dioses decidan el destino de ambos pueblos. Que hablen las armas.`,
        paz:          ({ to }) => `El clan ${to} acepta vuestra paz. La guerra entre vuestros pueblos ha terminado.`,
        _default:     ({ to, typeName }) => `El clan ${to} ha aceptado vuestra propuesta de ${typeName}.`,
    },
    accept_confirm: {
        paz:      ({ from }) => `Habéis aceptado la paz que os ofrecía el clan ${from}. La guerra entre vuestros pueblos ha terminado.`,
        _default: ({ from, typeName }) => `Habéis sellado el tratado de ${typeName} con el clan ${from}. Que los dioses sean testigos de vuestro juramento.`,
    },
    reject: {
        devotio:      ({ to }) => `El clan ${to} ha rechazado vuestro juramento de Devotio. Una herida al honor que no se olvida fácilmente.`,
        clientela:    ({ to }) => `El clan ${to} rechaza ofreceros su protección. Debéis buscar otros medios para garantizar vuestra seguridad.`,
        hospitium:    ({ to }) => `El clan ${to} ha declinado el Hospitium. Su posición queda clara.`,
        rehenes:      ({ to }) => `El clan ${to} se niega a aceptar rehenes. Ignorad la afrenta o responded con fuerza; la elección es vuestra.`,
        mercenariado: ({ to }) => `El clan ${to} ha rechazado el contrato. Sus lanzas seguirán al mejor postor.`,
        alianza:      ({ to }) => `El clan ${to} rechaza vuestra propuesta de alianza. Vuestra posición estratégica queda debilitada.`,
        tributo:      ({ to }) => `El clan ${to} se niega a pagar el tributo exigido. Esta afrenta pública no puede quedar sin respuesta.`,
        guerra:       ({ to }) => `El clan ${to} ignora vuestra declaración de guerra. Decidid si presionaréis o esperáis un momento más propicio.`,
        paz:          ({ to }) => `El clan ${to} rechaza vuestra paz. La guerra continúa.`,
        _default:     ({ to, typeName }) => `El clan ${to} ha rechazado vuestra propuesta de ${typeName}.`,
    },
    withdraw: {
        paz:      ({ breaker }) => `El clan ${breaker} ha retirado su propuesta de paz. La guerra continúa.`,
        _default: ({ breaker, typeName }) => `El clan ${breaker} ha retirado su propuesta de ${typeName}.`,
    },
    withdraw_confirm: {
        _default: ({ other, typeName }) => `Habéis retirado vuestra propuesta de ${typeName} al clan ${other}.`,
    },
    reject_confirm: {
        paz:      ({ from }) => `Habéis rechazado la paz que os ofrecía el clan ${from}. La guerra continúa.`,
        _default: ({ from, typeName }) => `Habéis rechazado la propuesta de ${typeName} del clan ${from}. Vuestros mensajeros llevan ya vuestra respuesta.`,
    },
    break: {
        devotio:      ({ breaker }) => `El clan ${breaker} ha profanado el sagrado juramento de Devotio. Los dioses no olvidarán este sacrilegio. Nuestros lazos han quedado rotos para siempre.`,
        clientela:    ({ breaker }) => `El clan ${breaker} ha decidido poner fin al vínculo de clientela. Solo los dioses saben qué estará tramando.`,
        hospitium:    ({ breaker }) => `El clan ${breaker} ha roto el Hospitium entre nuestros pueblos. La hospitalidad que nos ofrecimos queda mancillada.`,
        rehenes:      ({ breaker }) => `El clan ${breaker} ha puesto fin al acuerdo de rehenes unilateralmente. Las consecuencias de esta decisión están por ver.`,
        mercenariado: ({ breaker }) => `El clan ${breaker} ha rescindido el contrato de mercenariado. Sus lanzas ya no están a nuestro servicio.`,
        alianza:      ({ breaker }) => `El clan ${breaker} ha roto la alianza. Nuestras espadas ya no apuntan en la misma dirección. Revisad vuestras defensas.`,
        tributo:      ({ breaker }) => `El clan ${breaker} ha repudiado el tributo prometido. Esta traición justifica las más severas represalias.`,
        guerra:       ({ breaker }) => `El clan ${breaker} ha puesto fin al estado de guerra. La paz, aunque frágil, regresa a nuestras fronteras.`,
        _default:     ({ breaker, typeName }) => `El clan ${breaker} ha roto el tratado de ${typeName} unilateralmente.`,
    },
    break_confirm: {
        _default: ({ other, typeName }) => `Habéis puesto fin al tratado de ${typeName} con el clan ${other}. Vuestra reputación ha sufrido por ello.`,
    },
};

function _dipMsg(action, typeCode, params) {
    const group = _DIP_MSG[action];
    if (!group) return '';
    const fn = group[typeCode] ?? group._default;
    return fn ? fn(params) : '';
}

/**
 * RelationService.js
 * Handlers HTTP y lógica de negocio del sistema de relaciones políticas.
 *
 * Endpoints:
 *   POST /api/relations/propose        → proponer una relación
 *   POST /api/relations/:id/accept     → aceptar una relación pendiente
 *   POST /api/relations/:id/break      → romper una relación activa
 *   GET  /api/relations/:playerId      → relaciones activas de un jugador (público)
 *   GET  /api/relations/my             → relaciones propias (autenticado)
 *   GET  /api/relations/types          → catálogo de tipos (público)
 */

const pool = require('../../db.js');
const { Logger } = require('../utils/logger');
const cache = require('./CacheService.js');
const RelationModel = require('../models/RelationModel.js');
const NotificationService = require('./NotificationService.js');
const CharacterModel = require('../models/CharacterModel.js');
const DynastyService = require('./DynastyService.js');
const {
    TRIBUTO_MIN_RATE, TRIBUTO_MAX_RATE,
    TRIBUTO_MIN_MONTHS, TRIBUTO_MAX_MONTHS,
    MERCENARIOS_MIN_MONTHS, MERCENARIOS_MAX_MONTHS, MERCENARIOS_MIN_PAY,
    REPUTATION_BREAK_PENALTY,
    REPUTATION_WAR_BY_ATTACK, REPUTATION_WAR_BREAKING_TREATIES, REPUTATION_WAR_DEFENDING_CLIENT,
    REPUTATION_MIN, REPUTATION_MAX,
    TURNS_PER_MONTH,
    PEACE_BOT_REJECT_RATIO,
} = require('../config/RelationConfig.js');

const MAX_PENDING_PROPOSALS = 5;

class RelationService {

    // ── Helpers privados ──────────────────────────────────────

    /**
     * Resuelve el texto del juramento sustituyendo {payer} y {receiver}
     * por los nombres reales de los jugadores.
     */
    _resolveOath(template, payerName, receiverName) {
        if (!template) return null;
        return template
            .replace('{payer}',    payerName)
            .replace('{receiver}', receiverName);
    }

    /**
     * Construye la vista de una relación con los juramentos resueltos
     * desde la perspectiva de un jugador.
     */
    _buildRelationView(rel, viewerPlayerId) {
        const isPayer = rel.from_player_id === viewerPlayerId;
        const oath = isPayer
            ? this._resolveOath(rel.oath_payer_template,   rel.from_display_name, rel.to_display_name)
            : this._resolveOath(rel.oath_receiver_template, rel.from_display_name, rel.to_display_name);

        return {
            relation_id:    rel.relation_id,
            type_code:      rel.code,
            type_name:      rel.type_name,
            oath,
            from_player_id: rel.from_player_id,
            from_name:      rel.from_display_name,
            to_player_id:   rel.to_player_id,
            to_name:        rel.to_display_name,
            status:         rel.status,
            effective_rate: rel.effective_rate ?? null,
            terms_fixed_pay:        rel.terms_fixed_pay,
            terms_duration_months:  rel.terms_duration_months,
            expires_at_turn:        rel.expires_at_turn,
            started_at:     rel.started_at,
            days_active:    rel.days_active ?? null,   // game days (1 turn = 1 day)
            peace_proposed_by: rel.peace_proposed_by ?? null,
            peace_relation_id: rel.peace_relation_id ?? null,
            proposed_at:    rel.proposed_at,
            can_break:      isPayer ? rel.breakable_by_payer : rel.breakable_by_receiver,
        };
    }

    /** Adds (or subtracts) reputation, kept within REPUTATION_MIN..REPUTATION_MAX */
    async _changeReputation(client, playerId, delta) {
        await client.query(
            'UPDATE players SET reputation = LEAST($3, GREATEST($2, reputation + $1)) WHERE player_id = $4',
            [delta, REPUTATION_MIN, REPUTATION_MAX, playerId]
        );
    }

    // ── Validación ────────────────────────────────────────────

    /**
     * Verifica que la nueva relación no viola ninguna restricción.
     * Devuelve { ok: true } o { ok: false, message: '...' }.
     */
    async _validateNewRelation(client, fromId, toId, type, terms = {}) {
        // Peace: only between two lords at war; none of the treaty rules apply
        if (type.code === 'paz') {
            const between = await RelationModel.getActiveBetween(client, fromId, toId);
            if (!between.some(r => r.code === 'guerra')) {
                return { ok: false, message: 'No estáis en guerra con ese señor.' };
            }
            return { ok: true };
        }

        // 1. Restricción de cultura
        if (type.creator_cultures && type.creator_cultures.length > 0) {
            const { rows } = await client.query(
                'SELECT culture_id FROM players WHERE player_id = $1', [fromId]
            );
            if (!rows[0] || !type.creator_cultures.includes(rows[0].culture_id)) {
                return { ok: false, message: `Solo las culturas ${type.creator_cultures.join(',')} pueden proponer esta relación.` };
            }
        }

        // 2. Exclusividad del pagador
        if (type.exclusive_payer) {
            const existing = await RelationModel.getActiveAsPayerByType(client, fromId, type.code);
            if (existing) {
                return { ok: false, message: `Ya tienes una relación activa de tipo "${type.name}". Debes romperla primero.` };
            }
        }

        // 3. No relación duplicada entre los mismos jugadores y del mismo tipo
        const between = await RelationModel.getActiveBetween(client, fromId, toId);
        const duplicate = between.find(r => r.code === type.code);
        if (duplicate) {
            return { ok: false, message: `Ya existe una relación "${type.name}" activa entre estos jugadores.` };
        }

        // 4. Bloqueo de guerra: si alguno de los dos (o sus aliados nivel-1) está en guerra con el otro
        const myEnemyBlock    = await RelationModel.getWarEnemyBlock(client, fromId);
        const theirEnemyBlock = await RelationModel.getWarEnemyBlock(client, toId);

        if (myEnemyBlock.has(toId) || theirEnemyBlock.has(fromId)) {
            return { ok: false, message: 'No puedes firmar un tratado mientras estás en guerra con ese jugador o su bloque.' };
        }

        // 5. Tributo: no se puede entrar en clientela con un dominador mientras hay tributo activo
        if (type.code === 'clientela') {
            const hasActiveTributo = between.find(r => r.code === 'tributo');
            if (hasActiveTributo) {
                return { ok: false, message: 'No puedes entrar en clientela con tu dominador mientras el tributo esté activo.' };
            }
        }

        // 6. Validación de términos por tipo
        if (type.code === 'tributo') {
            const rate = parseFloat(terms.terms_rate ?? 0);
            if (rate < TRIBUTO_MIN_RATE || rate > TRIBUTO_MAX_RATE) {
                return { ok: false, message: `La tasa del tributo debe estar entre ${TRIBUTO_MIN_RATE * 100}% y ${TRIBUTO_MAX_RATE * 100}%.` };
            }
            const months = parseInt(terms.terms_duration_months ?? 0);
            if (months < TRIBUTO_MIN_MONTHS || months > TRIBUTO_MAX_MONTHS) {
                return { ok: false, message: `La duración del tributo debe estar entre ${TRIBUTO_MIN_MONTHS} y ${TRIBUTO_MAX_MONTHS} meses.` };
            }
        }

        if (type.code === 'mercenariado') {
            const pay = parseInt(terms.terms_fixed_pay ?? 0);
            if (pay < MERCENARIOS_MIN_PAY) {
                return { ok: false, message: `El pago mensual del mercenariado debe ser al menos ${MERCENARIOS_MIN_PAY} de oro.` };
            }
            const months = parseInt(terms.terms_duration_months ?? 0);
            if (months < MERCENARIOS_MIN_MONTHS || months > MERCENARIOS_MAX_MONTHS) {
                return { ok: false, message: `La duración del contrato debe ser entre ${MERCENARIOS_MIN_MONTHS} y ${MERCENARIOS_MAX_MONTHS} meses.` };
            }
        }

        return { ok: true };
    }

    // ── Endpoints ─────────────────────────────────────────────

    /**
     * POST /api/relations/propose
     * Body: { to_player_id, type_code, terms_rate?, terms_fixed_pay?, terms_duration_months?, hostage_character_id? }
     */
    async propose(req, res) {
        const from_player_id = req.user.player_id;
        const { to_player_id, type_code, terms_rate, terms_fixed_pay, terms_duration_months, hostage_character_id } = req.body;

        if (!to_player_id || !type_code) {
            return res.status(400).json({ success: false, message: 'Faltan parámetros: to_player_id y type_code.' });
        }
        if (to_player_id === from_player_id) {
            return res.status(400).json({ success: false, message: 'No puedes proponer una relación contigo mismo.' });
        }

        const client = await pool.connect();
        try {
            await client.query('BEGIN');

            const type = await RelationModel.getType(client, type_code);
            if (!type) {
                await client.query('ROLLBACK');
                return res.status(400).json({ success: false, message: `Tipo de relación desconocido: ${type_code}` });
            }

            // Tributo: los términos los fija el receptor (to), no el proponente (from)
            // Si lo propone el pagador, se permite; el receptor los puede revisar al aceptar
            const terms = { terms_rate, terms_fixed_pay, terms_duration_months };
            const validation = await this._validateNewRelation(client, from_player_id, to_player_id, type, terms);
            if (!validation.ok) {
                await client.query('ROLLBACK');
                return res.status(400).json({ success: false, message: validation.message });
            }

            // No repeated proposals, and a cap on how many can wait at once
            const { rows: pendingRows } = await client.query(
                `SELECT COUNT(*)::int AS total,
                        COUNT(*) FILTER (WHERE to_player_id = $2 AND type_id = $3)::int AS same
                 FROM player_relations
                 WHERE from_player_id = $1 AND status = 'pending'`,
                [from_player_id, to_player_id, type.id]
            );
            if (type.code === 'paz') {
                const { rows: theirs } = await client.query(
                    `SELECT 1 FROM player_relations
                     WHERE from_player_id = $1 AND to_player_id = $2 AND type_id = $3 AND status = 'pending'`,
                    [to_player_id, from_player_id, type.id]
                );
                if (theirs.length > 0) {
                    await client.query('ROLLBACK');
                    return res.status(400).json({ success: false, message: 'Ese señor ya te ha propuesto la paz. Acéptala en Propuestas.' });
                }
            }
            if (pendingRows[0].same > 0) {
                await client.query('ROLLBACK');
                return res.status(400).json({ success: false, message: 'Ya le has hecho esta propuesta y está pendiente de respuesta.' });
            }
            if (pendingRows[0].total >= MAX_PENDING_PROPOSALS) {
                await client.query('ROLLBACK');
                return res.status(400).json({ success: false, message: `Tienes ${MAX_PENDING_PROPOSALS} propuestas sin responder. Espera a que contesten o retira alguna.` });
            }

            const relation = await RelationModel.create(client, {
                type_id: type.id,
                from_player_id,
                to_player_id,
                terms_rate:             type.code === 'tributo'      ? parseFloat(terms_rate)           : null,
                terms_fixed_pay:        type.code === 'mercenariado' ? parseInt(terms_fixed_pay)         : null,
                terms_duration_months:  ['tributo','mercenariado'].includes(type.code) ? parseInt(terms_duration_months) : null,
                hostage_character_id:   type.code === 'rehenes' ? hostage_character_id : null,
            });

            await RelationModel.logEvent(client, {
                relation_id:     relation.relation_id,
                event_type:      'proposed',
                actor_player_id: from_player_id,
            });

            // Notificaciones a ambas partes
            const { rows: nameRows } = await client.query(
                'SELECT player_id, display_name FROM players WHERE player_id = ANY($1)',
                [[from_player_id, to_player_id]]
            );
            const nameMap  = Object.fromEntries(nameRows.map(r => [r.player_id, r.display_name]));
            const fromName = nameMap[from_player_id] ?? String(from_player_id);
            const toName   = nameMap[to_player_id]   ?? String(to_player_id);
            const rateVal  = relation.terms_rate   ? Math.round(relation.terms_rate * 100) : null;
            const msgParams = { from: fromName, to: toName, typeName: type.name, rate: rateVal, months: relation.terms_duration_months, pay: relation.terms_fixed_pay };

            await Promise.all([
                NotificationService.createSystemNotification(to_player_id,   'General', _dipMsg('propose',         type.code, msgParams), null),
                NotificationService.createSystemNotification(from_player_id, 'General', _dipMsg('propose_confirm', type.code, msgParams), null),
            ]);

            await client.query('COMMIT');
            Logger.action(`Player ${from_player_id} propone "${type.code}" a player ${to_player_id}`, { relation_id: relation.relation_id });
            return res.json({ success: true, relation_id: relation.relation_id, type_name: type.name });

        } catch (err) {
            await client.query('ROLLBACK');
            Logger.error(err, { endpoint: '/relations/propose', userId: from_player_id });
            return res.status(500).json({ success: false, message: 'Error al proponer la relación.' });
        } finally {
            client.release();
        }
    }

    /**
     * POST /api/relations/:id/accept
     * Solo el destinatario (to_player_id) puede aceptar.
     */
    async accept(req, res) {
        const player_id   = req.user.player_id;
        const relation_id = parseInt(req.params.id);

        const client = await pool.connect();
        try {
            await client.query('BEGIN');

            const rel = await RelationModel.getById(client, relation_id);
            if (!rel) {
                await client.query('ROLLBACK');
                return res.status(404).json({ success: false, message: 'Relación no encontrada.' });
            }
            if (rel.to_player_id !== player_id) {
                await client.query('ROLLBACK');
                return res.status(403).json({ success: false, message: 'Solo el destinatario puede aceptar esta relación.' });
            }
            if (rel.status !== 'pending') {
                await client.query('ROLLBACK');
                return res.status(400).json({ success: false, message: `La relación ya está en estado "${rel.status}".` });
            }

            // Lock both players (fixed order, no deadlocks; NO KEY UPDATE so pool notifications'
            // FK checks are not blocked) so two accepts involving the same
            // payer run one after the other and the exclusivity/duplicate checks see each other
            await client.query(
                'SELECT player_id FROM players WHERE player_id = ANY($1::int[]) ORDER BY player_id FOR NO KEY UPDATE',
                [[rel.from_player_id, rel.to_player_id]]
            );

            // Re-validar (las condiciones pueden haber cambiado mientras estaba pendiente)
            const type = await RelationModel.getType(client, rel.code);
            const recheck = await this._validateNewRelation(client, rel.from_player_id, rel.to_player_id, type, {
                terms_rate:            rel.terms_rate,
                terms_fixed_pay:       rel.terms_fixed_pay,
                terms_duration_months: rel.terms_duration_months,
            });
            if (!recheck.ok) {
                await client.query('ROLLBACK');
                return res.status(400).json({ success: false, message: recheck.message });
            }

            // Obtener turno actual para calcular expires_at_turn
            const { rows: ws } = await client.query('SELECT current_turn FROM world_state WHERE id = 1');
            const currentTurn  = ws[0]?.current_turn ?? 0;

            if (rel.code === 'paz') {
                await this._signPeace(client, rel, currentTurn);
                await client.query('COMMIT');
                Logger.action(`Player ${player_id} acepta la paz con player ${rel.from_player_id}`, { relation_id });
                return res.json({ success: true, peace: true });
            }

            const activated = await RelationModel.activate(client, relation_id, currentTurn, TURNS_PER_MONTH);
            if (!activated) {
                await client.query('ROLLBACK');
                return res.status(409).json({ success: false, message: 'La propuesta ya no está pendiente.' });
            }

            await RelationModel.logEvent(client, {
                relation_id,
                event_type:      'accepted',
                actor_player_id: player_id,
            });

            // Declaring war on an enemy of one of your clients is honourable: +reputation
            let defendedClient = null;
            if (rel.code === 'guerra') {
                defendedClient = await RelationModel.getClientAtWarWith(client, rel.from_player_id, rel.to_player_id);
                if (defendedClient) {
                    await this._changeReputation(client, rel.from_player_id, REPUTATION_WAR_DEFENDING_CLIENT);
                    await NotificationService.createInTransaction(client, rel.from_player_id, 'Militar',
                        `**Guerra en defensa de vuestro protegido**\n\nAl declarar la guerra al clan ${rel.to_display_name}, acudís en ayuda del clan ${defendedClient.client_name}. Ganáis ${REPUTATION_WAR_DEFENDING_CLIENT} puntos de reputación.`,
                        currentTurn);
                }
            }

            // Notificaciones a ambas partes
            const rateVal2   = rel.terms_rate ? Math.round(rel.terms_rate * 100) : null;
            const msgParams2 = { from: rel.from_display_name, to: rel.to_display_name, typeName: rel.type_name, rate: rateVal2, months: rel.terms_duration_months };
            await Promise.all([
                NotificationService.createSystemNotification(rel.from_player_id, 'General', _dipMsg('accept',         rel.code, msgParams2), null),
                NotificationService.createSystemNotification(player_id,          'General', _dipMsg('accept_confirm', rel.code, msgParams2), null),
            ]);

            await client.query('COMMIT');
            Logger.action(`Player ${player_id} acepta relación ${relation_id} (${rel.code})`, { relation_id });
            return res.json({ success: true, relation: activated });

        } catch (err) {
            await client.query('ROLLBACK');
            Logger.error(err, { endpoint: '/relations/accept', userId: player_id, relation_id });
            return res.status(500).json({ success: false, message: 'Error al aceptar la relación.' });
        } finally {
            client.release();
        }
    }

    /**
     * POST /api/relations/:id/break
     * Body: { reason? }
     * Cualquiera de las partes puede romperla (excepto devotio, que es irrompible).
     */
    async breakRelation(req, res) {
        const player_id   = req.user.player_id;
        const relation_id = parseInt(req.params.id);
        const reason      = req.body?.reason ?? 'broken';

        const client = await pool.connect();
        try {
            await client.query('BEGIN');

            const rel = await RelationModel.getById(client, relation_id);
            if (!rel) {
                await client.query('ROLLBACK');
                return res.status(404).json({ success: false, message: 'Relación no encontrada.' });
            }
            if (rel.status !== 'active' && rel.status !== 'pending') {
                await client.query('ROLLBACK');
                return res.status(400).json({ success: false, message: 'La relación ya ha terminado.' });
            }

            const isPayer    = rel.from_player_id === player_id;
            const isReceiver = rel.to_player_id   === player_id;
            if (!isPayer && !isReceiver) {
                await client.query('ROLLBACK');
                return res.status(403).json({ success: false, message: 'No eres parte de esta relación.' });
            }

            // A pending proposal can always be withdrawn or rejected, at no cost;
            // the breakable_by_* rules and the reputation penalty are for active relations
            const isPending = rel.status === 'pending';

            if (!isPending && rel.code === 'guerra') {
                await client.query('ROLLBACK');
                return res.status(403).json({ success: false, message: 'La guerra no se puede romper. Propón la paz y espera a que la otra parte la acepte.' });
            }

            // Devotio: irrompible por cualquiera
            if (!isPending && !rel.breakable_by_payer && !rel.breakable_by_receiver) {
                await client.query('ROLLBACK');
                return res.status(403).json({ success: false, message: 'Esta relación no puede romperse unilateralmente. Solo termina por muerte del patrón en combate.' });
            }
            if (!isPending && isPayer && !rel.breakable_by_payer) {
                await client.query('ROLLBACK');
                return res.status(403).json({ success: false, message: 'No tienes permiso para romper esta relación.' });
            }
            if (!isPending && isReceiver && !rel.breakable_by_receiver) {
                await client.query('ROLLBACK');
                return res.status(403).json({ success: false, message: 'El receptor no puede romper esta relación unilateralmente.' });
            }

            const endReason = isPayer ? 'broken_payer' : 'broken_receiver';
            await RelationModel.end(client, relation_id, endReason);
            await RelationModel.logEvent(client, {
                relation_id,
                event_type:      'broken',
                actor_player_id: player_id,
                details:         { reason },
            });

            // Penalización de reputación al que rompe (no al que rechaza o retira una propuesta)
            if (!isPending) {
                await client.query(
                    `UPDATE players
                     SET reputation = GREATEST(-100, reputation + $1)
                     WHERE player_id = $2`,
                    [REPUTATION_BREAK_PENALTY, player_id]
                );
            }

            // Notificaciones a ambas partes — diferenciar rechazo (pending) de ruptura (active)
            const otherPlayerId = isPayer ? rel.to_player_id   : rel.from_player_id;
            const otherName     = isPayer ? rel.to_display_name : rel.from_display_name;
            const breakerName   = isPayer ? rel.from_display_name : rel.to_display_name;
            // Pending: the proposer withdraws it, the recipient rejects it
            const isWithdrawal  = isPending && isPayer;
            const action        = isWithdrawal ? 'withdraw' : isPending ? 'reject' : 'break';
            const confirmAction = `${action}_confirm`;
            const msgParams3    = { from: rel.from_display_name, to: rel.to_display_name, breaker: breakerName, other: otherName, typeName: rel.type_name };

            await Promise.all([
                NotificationService.createSystemNotification(otherPlayerId, 'General', _dipMsg(action,        rel.code, msgParams3), null),
                NotificationService.createSystemNotification(player_id,     'General', _dipMsg(confirmAction, rel.code, msgParams3), null),
            ]);

            await client.query('COMMIT');
            Logger.action(`Player ${player_id} rompe relación ${relation_id} (${rel.code}) — ${endReason}`, { relation_id });
            return res.json({ success: true, end_reason: endReason });

        } catch (err) {
            await client.query('ROLLBACK');
            Logger.error(err, { endpoint: '/relations/break', userId: player_id, relation_id });
            return res.status(500).json({ success: false, message: 'Error al romper la relación.' });
        } finally {
            client.release();
        }
    }

    /**
     * GET /api/relations/types
     * Catálogo público de todos los tipos de relación.
     */
    async getTypes(req, res) {
        const CACHE_KEY = 'static:relation_types';
        const cached = cache.get(CACHE_KEY);
        if (cached) return res.json(cached);
        const client = await pool.connect();
        try {
            const types = await RelationModel.getAllTypes(client);
            const payload = { success: true, types };
            cache.set(CACHE_KEY, payload, 0);
            return res.json(payload);
        } catch (err) {
            Logger.error(err, { endpoint: '/relations/types' });
            return res.status(500).json({ success: false, message: 'Error al obtener tipos de relación.' });
        } finally {
            client.release();
        }
    }

    /**
     * GET /api/relations/my
     * Relaciones activas del jugador autenticado, con juramentos resueltos.
     */
    async getMy(req, res) {
        const player_id = req.user.player_id;
        const client = await pool.connect();
        try {
            const rows = await RelationModel.getActiveByPlayer(client, player_id);
            const relations = rows.map(r => this._buildRelationView(r, player_id));
            return res.json({ success: true, relations });
        } catch (err) {
            Logger.error(err, { endpoint: '/relations/my', userId: player_id });
            return res.status(500).json({ success: false, message: 'Error al obtener tus relaciones.' });
        } finally {
            client.release();
        }
    }

    /**
     * GET /api/relations/:playerId
     * Relaciones activas de cualquier jugador (público).
     */
    async getByPlayer(req, res) {
        const target_id = parseInt(req.params.playerId);
        const viewer_id = req.user?.player_id ?? null; // puede ser público (sin auth)
        const client = await pool.connect();
        try {
            const rows = await RelationModel.getActiveByPlayer(client, target_id);
            // En vista pública usamos el target como "viewer" para resolver juramento
            const relations = rows.map(r => this._buildRelationView(r, target_id));
            return res.json({ success: true, relations });
        } catch (err) {
            Logger.error(err, { endpoint: '/relations/:playerId', playerId: target_id });
            return res.status(500).json({ success: false, message: 'Error al obtener relaciones del jugador.' });
        } finally {
            client.release();
        }
    }

    /**
     * GET /api/relations/pending
     * Propuestas pendientes recibidas por el jugador autenticado.
     */
    async getPending(req, res) {
        const player_id = req.user.player_id;
        const client = await pool.connect();
        try {
            const { rows } = await client.query(`
                SELECT pr.*,
                       rt.code, rt.name AS type_name,
                       rt.oath_payer_template, rt.oath_receiver_template,
                       rt.breakable_by_payer, rt.breakable_by_receiver,
                       pf.display_name AS from_display_name,
                       pt.display_name AS to_display_name
                FROM player_relations pr
                JOIN relation_types rt ON rt.id = pr.type_id
                JOIN players pf ON pf.player_id = pr.from_player_id
                JOIN players pt ON pt.player_id = pr.to_player_id
                WHERE pr.status = 'pending'
                  AND pr.to_player_id = $1
                ORDER BY pr.proposed_at DESC
            `, [player_id]);
            const pending = rows.map(r => this._buildRelationView(r, player_id));
            return res.json({ success: true, pending });
        } catch (err) {
            Logger.error(err, { endpoint: '/relations/pending', userId: player_id });
            return res.status(500).json({ success: false, message: 'Error al obtener propuestas pendientes.' });
        } finally {
            client.release();
        }
    }

    // ── Paz ───────────────────────────────────────────────────

    /**
     * Accepted peace proposal: ends the war between the two lords and the proposal itself.
     * No reputation change. Both notices are written inside the transaction.
     * Used by RelationService.accept (players) and answerPeaceProposals (bots).
     *
     * @param {object} client - pg client with an open transaction
     * @param {object} rel    - the pending "paz" relation (RelationModel.getById row)
     */
    async _signPeace(client, rel, turn) {
        const { rows: wars } = await client.query(`
            UPDATE player_relations pr
            SET status = 'ended', ended_at = NOW(), end_reason = 'peace'
            FROM relation_types rt
            WHERE rt.id = pr.type_id AND rt.code = 'guerra' AND pr.status = 'active'
              AND ((pr.from_player_id = $1 AND pr.to_player_id = $2) OR
                   (pr.from_player_id = $2 AND pr.to_player_id = $1))
            RETURNING pr.relation_id
        `, [rel.from_player_id, rel.to_player_id]);
        for (const war of wars) {
            await RelationModel.logEvent(client, {
                relation_id: war.relation_id, event_type: 'peace',
                actor_player_id: rel.to_player_id, turn_number: turn,
            });
        }

        await RelationModel.end(client, rel.relation_id, 'accepted');
        await RelationModel.logEvent(client, {
            relation_id: rel.relation_id, event_type: 'accepted',
            actor_player_id: rel.to_player_id, turn_number: turn,
        });

        const params = { from: rel.from_display_name, to: rel.to_display_name, typeName: rel.type_name };
        await NotificationService.createInTransaction(client, rel.from_player_id, 'General', _dipMsg('accept', 'paz', params), turn);
        await NotificationService.createInTransaction(client, rel.to_player_id,   'General', _dipMsg('accept_confirm', 'paz', params), turn);
    }

    /** Rejected peace proposal (bots; players reject through breakRelation) */
    async _rejectPeace(client, rel, turn) {
        await RelationModel.end(client, rel.relation_id, 'broken_receiver');
        await RelationModel.logEvent(client, {
            relation_id: rel.relation_id, event_type: 'broken',
            actor_player_id: rel.to_player_id, turn_number: turn, details: { reason: 'rejected' },
        });
        const params = { from: rel.from_display_name, to: rel.to_display_name, typeName: rel.type_name };
        await NotificationService.createInTransaction(client, rel.from_player_id, 'General', _dipMsg('reject', 'paz', params), turn);
        await NotificationService.createInTransaction(client, rel.to_player_id,   'General', _dipMsg('reject_confirm', 'paz', params), turn);
    }

    /**
     * A bot answers the peace proposals it has received: it accepts unless its troops exceed
     * the proposer's by PEACE_BOT_REJECT_RATIO. Each answer runs in its own transaction.
     * @returns {Promise<Array<{relation_id:number, accepted:boolean}>>}
     */
    async answerPeaceProposals(botPlayerId, turn) {
        const { rows: proposals } = await pool.query(`
            SELECT pr.relation_id
            FROM player_relations pr
            JOIN relation_types rt ON rt.id = pr.type_id
            WHERE rt.code = 'paz' AND pr.status = 'pending' AND pr.to_player_id = $1
            ORDER BY pr.proposed_at
        `, [botPlayerId]);

        const answers = [];
        for (const { relation_id } of proposals) {
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                const rel = await RelationModel.getById(client, relation_id);
                if (!rel || rel.status !== 'pending') { await client.query('ROLLBACK'); continue; }
                await client.query(
                    'SELECT player_id FROM players WHERE player_id = ANY($1::int[]) ORDER BY player_id FOR NO KEY UPDATE',
                    [[rel.from_player_id, rel.to_player_id]]
                );

                // The war may have ended meanwhile: the proposal is then void
                const type = await RelationModel.getType(client, 'paz');
                const check = await this._validateNewRelation(client, rel.from_player_id, rel.to_player_id, type);
                if (!check.ok) {
                    await RelationModel.end(client, relation_id, 'invalid');
                    await client.query('COMMIT');
                    continue;
                }

                const { rows: strength } = await client.query(`
                    SELECT a.player_id, COALESCE(SUM(t.quantity), 0)::int AS troops
                    FROM armies a
                    JOIN troops t ON t.army_id = a.army_id
                    WHERE a.player_id = ANY($1::int[])
                    GROUP BY a.player_id
                `, [[rel.from_player_id, rel.to_player_id]]);
                const troopsOf = (id) => strength.find(r => r.player_id === id)?.troops ?? 0;
                const botTroops      = troopsOf(rel.to_player_id);
                const proposerTroops = troopsOf(rel.from_player_id);
                const accepted = botTroops <= proposerTroops * PEACE_BOT_REJECT_RATIO;

                if (accepted) await this._signPeace(client, rel, turn);
                else          await this._rejectPeace(client, rel, turn);
                await client.query('COMMIT');

                Logger.bot(botPlayerId, `[TURN ${turn}] paz con ${rel.from_display_name}: ${accepted ? 'aceptada' : 'rechazada'} (tropas ${botTroops} vs ${proposerTroops})`);
                answers.push({ relation_id, accepted });
            } catch (err) {
                await client.query('ROLLBACK').catch(() => {});
                Logger.error(err, { context: 'RelationService.answerPeaceProposals', botPlayerId, relation_id, turn });
            } finally {
                client.release();
            }
        }
        return answers;
    }

    // ── Hook: ataque a un señor con el que no hay guerra ──────

    /**
     * Any attack on another lord (army, fief or character) is a declaration of war if the
     * two are not at war yet: every treaty or proposal between them ends, an active
     * "guerra" relation starts, and both get a military notice. Runs inside the attack's
     * transaction, before combat, so a broken alliance no longer joins a coalition.
     *
     * @param {object} client       - pg client with an open transaction
     * @param {number} attackerId
     * @param {number|null} defenderId - null (rebels, free land) does nothing
     * @param {{ target: string, turn?: number }} opts - target: how the attack reads in the
     *        notice, e.g. "el ejército Legio I"
     * @returns {Promise<null | { relation_id: number, cancelled: string[] }>} null if no war was declared
     */
    async declareWarOnAttack(client, attackerId, defenderId, { target, turn } = {}) {
        if (!defenderId || !attackerId || Number(defenderId) === Number(attackerId)) return null;

        // Lock both lords (fixed order) so two simultaneous attacks declare only one war.
        // NO KEY UPDATE, not UPDATE: pool notifications sent before COMMIT insert rows whose
        // FK check takes KEY SHARE on these players; FOR UPDATE would block them forever.
        await client.query(
            'SELECT player_id FROM players WHERE player_id = ANY($1::int[]) ORDER BY player_id FOR NO KEY UPDATE',
            [[attackerId, defenderId]]
        );
        const between = await RelationModel.getActiveBetween(client, attackerId, defenderId);
        if (between.some(r => r.code === 'guerra')) return null;

        const warType = await RelationModel.getType(client, 'guerra');
        if (!warType) throw new Error('Tipo de relación "guerra" no encontrado');

        let currentTurn = turn;
        if (currentTurn === undefined || currentTurn === null) {
            const { rows: ws } = await client.query('SELECT current_turn FROM world_state WHERE id = 1');
            currentTurn = ws[0]?.current_turn ?? 0;
        }

        const ended = await RelationModel.endAllBetween(client, attackerId, defenderId, 'war_declared');
        for (const rel of ended) {
            await RelationModel.logEvent(client, {
                relation_id:     rel.relation_id,
                event_type:      'broken',
                actor_player_id: attackerId,
                turn_number:     currentTurn,
                details:         { reason: 'attack' },
            });
        }

        // Attacking without declaring war costs reputation, more if it betrays an active treaty
        // (a pending proposal is not a treaty yet). Defending a client who is already at war
        // with the defender is honourable instead, and earns reputation.
        const brokeTreaties = ended.some(r => r.previous_status === 'active');
        const defendedClient = await RelationModel.getClientAtWarWith(client, attackerId, defenderId);
        const reputationChange = defendedClient ? REPUTATION_WAR_DEFENDING_CLIENT
            : brokeTreaties ? REPUTATION_WAR_BREAKING_TREATIES : REPUTATION_WAR_BY_ATTACK;
        await this._changeReputation(client, attackerId, reputationChange);

        const war = await RelationModel.createActive(client, {
            type_id: warType.id, from_player_id: attackerId, to_player_id: defenderId,
        });
        await RelationModel.logEvent(client, {
            relation_id:     war.relation_id,
            event_type:      'declared_by_attack',
            actor_player_id: attackerId,
            turn_number:     currentTurn,
            details:         { target },
        });

        const { rows: nameRows } = await client.query(
            'SELECT player_id, display_name FROM players WHERE player_id = ANY($1::int[])',
            [[attackerId, defenderId]]
        );
        const nameOf = id => nameRows.find(r => r.player_id === Number(id))?.display_name ?? `#${id}`;
        const attackerName = nameOf(attackerId);
        const defenderName = nameOf(defenderId);

        // Active treaties and pending proposals, each named once
        const cancelled = [...new Set(ended.map(r =>
            r.previous_status === 'pending' ? `la propuesta de ${r.type_name.toLowerCase()}` : r.type_name.toLowerCase()
        ))];
        const treatiesLine = cancelled.length
            ? `\n\nQuedan rotos los tratados entre ambos clanes: ${cancelled.join(', ')}.`
            : '';
        const what = target ? ` ${target}` : '';

        await NotificationService.createInTransaction(client, defenderId, 'Militar',
            `**El clan ${attackerName} os ha declarado la guerra**\n\n`
            + `Sus tropas han atacado${what} sin previo aviso. Desde ahora vuestros clanes están en guerra.`
            + treatiesLine,
            currentTurn);
        await NotificationService.createInTransaction(client, attackerId, 'Militar',
            `**Habéis declarado la guerra al clan ${defenderName}**\n\n`
            + `Al atacar${what}, vuestro clan ha entrado en guerra con el suyo.`
            + treatiesLine
            + (defendedClient
                ? `\n\nAcudís en defensa de vuestro protegido, el clan ${defendedClient.client_name}, que ya estaba en guerra con ellos. Ganáis ${reputationChange} puntos de reputación.`
                : `\n\nAtacar sin declarar antes la guerra${brokeTreaties ? ' y traicionar vuestros tratados' : ''} os cuesta ${Math.abs(reputationChange)} puntos de reputación.`),
            currentTurn);

        Logger.action(`Player ${attackerId} declara la guerra a player ${defenderId} al atacar${what}`, {
            relation_id: war.relation_id, cancelled: ended.map(r => r.relation_id),
        });
        return { relation_id: war.relation_id, cancelled, reputation_change: reputationChange };
    }

    // ── Hook: muerte del personaje principal ──────────────────

    /**
     * Llamar cuando el main_character de un jugador muere en combate.
     * Dispara la cascade de devotio: los seguidores pierden su propio main_character
     * y el 10% de sus tropas.
     *
     * @param {object} client         - pg client con transacción activa
     * @param {number} patronPlayerId - jugador cuyo main_character murió
     * @param {number} currentTurn
     */
    async onMainCharacterDeath(client, patronPlayerId, currentTurn) {
        const followers = await RelationModel.getActiveDevotioFollowers(client, patronPlayerId);
        if (followers.length === 0) return;

        const { DEVOTIO_TROOP_LOSS_FRACTION } = require('../config/RelationConfig.js');

        for (const { relation_id, follower_id } of followers) {
            // 1. Kill the follower's leader; the dynasty moves on as with any other death
            const { rows: leaders } = await client.query(`
                SELECT id FROM characters
                WHERE player_id = $1 AND is_main_character = TRUE AND health > 0
            `, [follower_id]);
            for (const { id } of leaders) {
                await CharacterModel.killCharacter(client, id);
                await DynastyService.handleSuccession(client, follower_id, id, currentTurn);
            }

            // 2. Quitar DEVOTIO_TROOP_LOSS_FRACTION de sus tropas
            await client.query(`
                UPDATE troops t
                SET quantity = GREATEST(0, FLOOR(t.quantity * $1))
                FROM armies a
                WHERE t.army_id = a.army_id AND a.player_id = $2
            `, [1 - DEVOTIO_TROOP_LOSS_FRACTION, follower_id]);

            // Limpiar tropas a 0
            await client.query(`
                DELETE FROM troops t
                USING armies a
                WHERE t.army_id = a.army_id AND a.player_id = $1 AND t.quantity <= 0
            `, [follower_id]);

            // 3. Finalizar la relación
            await RelationModel.end(client, relation_id, 'patron_death');
            await RelationModel.logEvent(client, {
                relation_id,
                event_type:  'patron_death',
                turn_number: currentTurn,
            });

            // 4. Notificar al seguidor
            await NotificationService.createSystemNotification(
                follower_id,
                'El Patrón ha caído',
                `💀 Tu patrón ha muerto en combate. Según el juramento de Devotio, tu personaje principal ha perecido y tus tropas han sufrido bajas.`,
                currentTurn
            );
        }

        Logger.engine(`[TURN ${currentTurn}] Devotio cascade: patrón ${patronPlayerId} murió → ${followers.length} seguidor(es) afectados`);
    }
}

module.exports = new RelationService();
