'use strict';
/**
 * newbieProtection.js
 * New players cannot be attacked (army attack, fief conquest, character capture) by other
 * players or bots until the first of these happens:
 *   · gameplay.newbie_protection_years game years since players.started_turn
 *     (1 turn = 1 day, 365 days a year; 0 disables the protection);
 *   · the player holds gameplay.newbie_protection_max_divisions comarcas (0 = no limit);
 *   · the player attacks another human player (players.protection_waived).
 * Bots are never protected. Attacking a bot does not end the protection.
 */

const { CONFIG } = require('../config.js');
const NotificationService = require('../services/NotificationService');

const DAYS_PER_YEAR = 365;

function settings() {
    const years        = Number(CONFIG.gameplay?.newbie_protection_years ?? 1);
    const maxDivisions = Number(CONFIG.gameplay?.newbie_protection_max_divisions ?? 2);
    return {
        years:        Number.isFinite(years) ? years : 1,
        maxDivisions: Number.isFinite(maxDivisions) ? maxDivisions : 2,
    };
}

/** Game time in words: "7 meses y 3 días", "1 año y 2 meses" */
function formatGameSpan(days) {
    const d = Math.max(0, Math.floor(days));
    const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    const years  = Math.floor(d / DAYS_PER_YEAR);
    const rest   = d % DAYS_PER_YEAR;
    const months = Math.floor(rest / (DAYS_PER_YEAR / 12));
    const dd     = rest - Math.floor(months * DAYS_PER_YEAR / 12);
    const parts = years > 0
        ? [plural(years, 'año', 'años'), months > 0 ? plural(months, 'mes', 'meses') : null]
        : months > 0
            ? [plural(months, 'mes', 'meses'), dd > 0 ? plural(dd, 'día', 'días') : null]
            : [plural(Math.max(dd, 1), 'día', 'días')];
    return parts.filter(Boolean).join(' y ');
}

/**
 * @param {object} db - pool or client
 * @returns {Promise<{ protected: boolean, until_turn?: number, days_left?: number,
 *                     divisions?: number, max_divisions?: number, name?: string, is_ai?: boolean }>}
 */
async function getProtection(db, playerId) {
    if (!playerId) return { protected: false };
    const { rows } = await db.query(`
        SELECT p.display_name, p.is_ai, p.started_turn, p.protection_waived,
               (SELECT current_turn FROM world_state WHERE id = 1) AS current_turn,
               (SELECT COUNT(*)::int FROM political_divisions d WHERE d.player_id = p.player_id) AS divisions
        FROM players p
        WHERE p.player_id = $1
    `, [playerId]);
    const row = rows[0];
    if (!row) return { protected: false };
    const base = { protected: false, name: row.display_name, is_ai: row.is_ai === true };
    if (row.is_ai || row.protection_waived || row.started_turn == null) return base;

    const { years, maxDivisions } = settings();
    if (years <= 0) return base;
    const untilTurn = row.started_turn + Math.round(years * DAYS_PER_YEAR);
    if (row.current_turn >= untilTurn) return base;
    if (maxDivisions > 0 && row.divisions >= maxDivisions) return base;

    return {
        ...base,
        protected:     true,
        until_turn:    untilTurn,
        days_left:     untilTurn - row.current_turn,
        divisions:     row.divisions,
        max_divisions: maxDivisions,
    };
}

/**
 * May attackerId attack defenderId? Only a protected defender stops it.
 * @returns {Promise<{ ok: true } | { ok: false, message: string }>}
 */
async function checkAttack(db, attackerId, defenderId) {
    if (!defenderId || Number(defenderId) === Number(attackerId)) return { ok: true };
    const p = await getProtection(db, defenderId);
    if (!p.protected) return { ok: true };
    const divisionsPart = p.max_divisions > 0 ? `reúna ${p.max_divisions} comarcas o ` : '';
    return {
        ok: false,
        message: `${p.name} es un señor recién llegado y está protegido: no se le puede atacar durante ${formatGameSpan(p.days_left)} más, salvo que antes ${divisionsPart}ataque a otro jugador.`,
    };
}

/**
 * A protected human who attacks another human loses the protection. Attacking a bot,
 * rebels or free land does not count. Runs inside the attack's transaction.
 */
async function waiveOnAttack(client, attackerId, defenderId, turn = null) {
    if (!attackerId || !defenderId || Number(attackerId) === Number(defenderId)) return false;
    const { rows } = await client.query(
        'SELECT is_ai FROM players WHERE player_id = $1', [defenderId]
    );
    if (!rows[0] || rows[0].is_ai) return false;

    const p = await getProtection(client, attackerId);
    if (!p.protected) return false;

    await client.query('UPDATE players SET protection_waived = TRUE WHERE player_id = $1', [attackerId]);
    await NotificationService.createInTransaction(client, attackerId, 'Militar',
        '**Fin de vuestra protección**\n\nAl atacar a otro señor habéis renunciado a la protección de los recién llegados. Desde ahora, cualquiera puede atacaros.',
        turn);
    return true;
}

module.exports = { getProtection, checkAttack, waiveOnAttack, formatGameSpan, settings };
