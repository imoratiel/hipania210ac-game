/**
 * supplyLine.js
 * Supply line of an army: whether it is connected to its kingdom.
 *
 * Supply network of a player:
 *   BFS from the sources (the capital, and every own fief with a finished
 *   military building — barracks or fortress — holding at least
 *   SUPPLY_DEPOT_MIN_FOOD food) through contiguous own fiefs, allied fiefs
 *   (alianza / mercenariado) and bridges. Own fiefs cut off from every
 *   source (enclaves) are NOT part of the network.
 *
 * An army is supplied when a path of at most SUPPLY_LINE_RANGE steps over
 * passable land (any owner; sea and rivers block, bridges pass) links its
 * hex to the network.
 *
 * Players without a capital have no network: they are supplied only when
 * their hex or a neighbour is their own or free land (legacy rule).
 * Rebel armies (no player) are always supplied.
 */

const h3 = require('h3-js');
const GAME_CONFIG = require('../config/constants.js');

const RANGE          = GAME_CONFIG.MILITARY?.SUPPLY_LINE_RANGE ?? 3;
const DEPOT_MIN_FOOD = GAME_CONFIG.MILITARY?.SUPPLY_DEPOT_MIN_FOOD ?? 1000;
const BRIDGE_ID = GAME_CONFIG.MAP.BRIDGE_TERRAIN_TYPE_ID;

/** Player ids whose land carries supply for playerId (itself + allies). */
async function getSupplyPartners(db, playerId) {
    const res = await db.query(`
        SELECT CASE WHEN pr.from_player_id = $1 THEN pr.to_player_id ELSE pr.from_player_id END AS ally_id
        FROM player_relations pr
        JOIN relation_types rt ON rt.id = pr.type_id
        WHERE pr.status = 'active'
          AND rt.code IN ('alianza', 'mercenariado')
          AND (pr.from_player_id = $1 OR pr.to_player_id = $1)
    `, [playerId]);
    return [playerId, ...res.rows.map(r => r.ally_id)];
}

/**
 * Set of h3 indexes connected to the player's capital or supply depots
 * through own/allied fiefs and bridges. Returns null when the player has
 * no capital.
 */
async function getSupplyNetwork(db, playerId) {
    const capRes = await db.query('SELECT capital_h3 FROM players WHERE player_id = $1', [playerId]);
    const capital = capRes.rows[0]?.capital_h3;
    if (!capital) return null;

    // Depots: own fiefs with a finished military building (barracks, fortress) and food in store
    const depotsRes = await db.query(`
        SELECT fb.h3_index
        FROM fief_buildings fb
        JOIN buildings b        ON b.id = fb.building_id
        JOIN building_types bt  ON bt.building_type_id = b.type_id
        JOIN h3_map m           ON m.h3_index = fb.h3_index
        JOIN territory_details td ON td.h3_index = fb.h3_index
        WHERE m.player_id = $1
          AND bt.name = 'military'
          AND fb.is_under_construction = FALSE
          AND td.food_stored >= $2
    `, [playerId, DEPOT_MIN_FOOD]);
    const sources = [capital, ...depotsRes.rows.map(r => r.h3_index)];

    const partners = await getSupplyPartners(db, playerId);
    const cellsRes = await db.query(`
        SELECT h3_index FROM h3_map
        WHERE player_id = ANY($1::int[]) OR terrain_type_id = $2
    `, [partners, BRIDGE_ID]);
    const friendly = new Set(cellsRes.rows.map(r => r.h3_index));

    const network = new Set(sources);
    const queue = [...sources];
    while (queue.length > 0) {
        const current = queue.pop();
        for (const n of h3.gridDisk(current, 1)) {
            if (!network.has(n) && friendly.has(n)) {
                network.add(n);
                queue.push(n);
            }
        }
    }
    return network;
}

/**
 * Supply status of an army of playerId standing on h3Index.
 * @param {Object} db       - pg client or pool
 * @param {Object} [cache]  - optional Map playerId → network, reused within one request/turn
 * @returns {Promise<{ supplied: boolean, distance: number|null, has_capital: boolean }>}
 *   distance = steps to the network (0 = inside it), null when not reachable.
 */
async function getArmySupply(db, h3Index, playerId, cache = null) {
    if (!playerId) return { supplied: true, distance: 0, has_capital: false };

    let network;
    if (cache && cache.has(playerId)) {
        network = cache.get(playerId);
    } else {
        network = await getSupplyNetwork(db, playerId);
        if (cache) cache.set(playerId, network);
    }

    // No capital → legacy rule: own or free land on the hex or next to it
    if (!network) {
        const res = await db.query(`
            SELECT 1 FROM h3_map
            WHERE h3_index = ANY($1) AND (player_id = $2 OR player_id IS NULL)
            LIMIT 1
        `, [h3.gridDisk(h3Index, 1), playerId]);
        const supplied = res.rows.length > 0;
        return { supplied, distance: supplied ? 1 : null, has_capital: false };
    }

    if (network.has(h3Index)) return { supplied: true, distance: 0, has_capital: true };

    // Passability of the cells within range (sea and rivers block; bridges pass)
    const area = h3.gridDisk(h3Index, RANGE);
    const terrRes = await db.query(`
        SELECT m.h3_index
        FROM h3_map m
        JOIN terrain_types tt ON tt.terrain_type_id = m.terrain_type_id
        WHERE m.h3_index = ANY($1) AND (tt.movement_cost >= 0 OR m.terrain_type_id = $2)
    `, [area, BRIDGE_ID]);
    const passable = new Set(terrRes.rows.map(r => r.h3_index));

    const visited = new Set([h3Index]);
    let frontier = [h3Index];
    for (let depth = 1; depth <= RANGE; depth++) {
        const next = [];
        for (const cell of frontier) {
            for (const n of h3.gridDisk(cell, 1)) {
                if (visited.has(n)) continue;
                visited.add(n);
                if (network.has(n)) return { supplied: true, distance: depth, has_capital: true };
                if (passable.has(n)) next.push(n);
            }
        }
        frontier = next;
        if (frontier.length === 0) break;
    }
    return { supplied: false, distance: null, has_capital: true };
}

module.exports = { getArmySupply, getSupplyNetwork, SUPPLY_LINE_RANGE: RANGE };
