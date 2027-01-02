/**
 * realmColors.js
 * Base colour of each realm (players.color), used on the map for realms that are
 * neither the viewer's own (always green) nor friendly to it (blue family): see
 * client/src/utils/mapStyles.js.
 *
 * The palette avoids greens and blues so those stay free for "own" and "friends".
 * Neighbouring realms (cells within NEIGHBOUR_RANGE of each other) get different
 * colours. A realm keeps its colour while no neighbour shares it, so colours stay
 * stable from turn to turn; only conflicts are repainted.
 */

const h3 = require('h3-js');
const { Logger } = require('../utils/logger');

// Well separated, saturated hues, readable as a light tint over the terrain.
// No greens, no blues (own and friends), and no browns or greys: over the terrain
// they look like free land.
const REALM_PALETTE = [
    '#d32f2f', // rojo
    '#7f0000', // granate
    '#f57c00', // naranja
    '#fbc02d', // amarillo
    '#6a1b9a', // morado
    '#9575cd', // violeta
    '#d81b60', // magenta
    '#e040fb', // fucsia
    '#f48fb1', // rosa
    '#ff8a65', // salmón
];

// Realms this close (in cells) count as neighbours: a one- or two-cell gap of free land
// still reads as one area on the map
const NEIGHBOUR_RANGE = 2;

/**
 * Builds playerId → Set(neighbour playerIds) from the owned cells.
 * @param {Array<{h3_index:string, player_id:number}>} cells
 */
function buildNeighbours(cells) {
    const owner = new Map(cells.map(c => [c.h3_index, c.player_id]));
    const neighbours = new Map();
    for (const { h3_index, player_id } of cells) {
        if (!neighbours.has(player_id)) neighbours.set(player_id, new Set());
        for (const n of h3.gridDisk(h3_index, NEIGHBOUR_RANGE)) {
            const other = owner.get(n);
            if (other !== undefined && other !== player_id) neighbours.get(player_id).add(other);
        }
    }
    return neighbours;
}

/**
 * Greedy colouring: realms in player_id order keep their colour if it is in the palette
 * and no already-coloured neighbour uses it; otherwise they take the palette colour no
 * neighbour uses, preferring the least used one overall.
 * Pure function: returns Map playerId → colour for the realms whose colour must change.
 *
 * @param {Array<{player_id:number, color:string|null}>} players - realms with land
 * @param {Map<number, Set<number>>} neighbours
 */
function computeRealmColors(players, neighbours) {
    const current = new Map(players.map(p => [p.player_id, (p.color || '').toLowerCase()]));
    const assigned = new Map();
    const usage = new Map(REALM_PALETTE.map(c => [c, 0]));
    const changes = new Map();

    for (const p of [...players].sort((a, b) => a.player_id - b.player_id)) {
        const taken = new Set();
        for (const n of neighbours.get(p.player_id) ?? []) {
            if (assigned.has(n)) taken.add(assigned.get(n));
        }
        let color = current.get(p.player_id);
        if (!usage.has(color) || taken.has(color)) {
            const free = REALM_PALETTE.filter(c => !taken.has(c));
            const pool = free.length > 0 ? free : REALM_PALETTE;
            color = pool.reduce((best, c) => (usage.get(c) < usage.get(best) ? c : best), pool[0]);
            changes.set(p.player_id, color);
        }
        assigned.set(p.player_id, color);
        usage.set(color, usage.get(color) + 1);
    }
    return changes;
}

/**
 * Recomputes and saves the realm colours. Safe to call any time (outside a transaction).
 * @param {Object} db - pg pool or client
 * @returns {Promise<number>} realms repainted
 */
async function refreshRealmColors(db) {
    try {
        const cellsRes = await db.query('SELECT h3_index, player_id FROM h3_map WHERE player_id IS NOT NULL');
        const playersRes = await db.query(`
            SELECT player_id, color FROM players
            WHERE player_id IN (SELECT DISTINCT player_id FROM h3_map WHERE player_id IS NOT NULL)
        `);
        const changes = computeRealmColors(playersRes.rows, buildNeighbours(cellsRes.rows));
        for (const [playerId, color] of changes) {
            await db.query('UPDATE players SET color = $1 WHERE player_id = $2', [color, playerId]);
        }
        if (changes.size > 0) Logger.engine(`[COLORS] ${changes.size} reino(s) repintado(s)`);
        return changes.size;
    } catch (err) {
        Logger.error(err, { context: 'realmColors.refreshRealmColors' });
        return 0;
    }
}

module.exports = { refreshRealmColors, computeRealmColors, buildNeighbours, REALM_PALETTE };
