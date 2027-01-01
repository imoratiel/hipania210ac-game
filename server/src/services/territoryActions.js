'use strict';

/**
 * territoryActions.js
 *
 * Shared action layer for territory and army orders. Human routes AND bots
 * (AIManagerService) MUST go through these functions, so every rule applies
 * equally to everyone and no game logic is duplicated for bots.
 *
 *   executeClaim(client, playerId, { h3_index }, meta?)
 *   executeFiefConquest(client, playerId, { army_id, h3_index }, meta?)
 *   executeMoveOrder(client, playerId, { army_id, target_h3 }, meta?)
 *   executeWorkerDestination(client, playerId, { worker_id, destination_h3 }, meta?)
 *   executeFarmUpgrade(client, playerId, { h3_index }, meta?)
 *   executeProclaimDivision(client, playerId, { capital_h3, fiefs, name? }, meta?)
 *
 * Every function takes an open transaction client; the caller owns BEGIN / COMMIT /
 * ROLLBACK. Validation failures throw GameActionError (Spanish, player-facing).
 * Lives apart from gameActions.js to avoid the require cycle
 * gameActions → resistance_system → CombatService → gameActions.
 */

const h3                    = require('h3-js');
const KingdomModel          = require('../models/KingdomModel');
const ArmyModel             = require('../models/ArmyModel');
const CombatModel           = require('../models/CombatModel');
const DivisionModel         = require('../models/DivisionModel');
const WorkerModel           = require('../models/WorkerModel');
const ArmySimulationService = require('./ArmySimulationService');
const NotificationService   = require('./NotificationService');
const infrastructure        = require('../logic/infrastructure');
const { calcMilitiaPower, processCapitalCollapse, GRACE_TURNS_DEFAULT } = require('../logic/conquest_system');
const { findContiguousFiefs, senorioMaxFiefs } = require('../logic/contiguitySearch');
const { generateDivisionName }  = require('../logic/CulturalNameGenerator');
const { getUniqueDivisionName } = require('../logic/NamingService');
const { CONFIG }            = require('../config.js');
const newbieProtection      = require('../logic/newbieProtection');
const GAME_CONFIG           = require('../config/constants');
const { Logger }            = require('../utils/logger');
const { GameActionError, canPerformAction, applyCooldown, processConquestLoot, inheritCooldowns } = require('./gameActions');
const { validateName, NAME_RULES } = require('../utils/nameValidator');
const { isCampaignSeason } = require('../utils/gameCalendar');
const { getArmySupply }    = require('../logic/supplyLine');

// Gold cost of colonizing a free hex (the first fief and the exile refoundation are free)
const CLAIM_COST_GOLD = 100;

const fmt = (n) => Number(n || 0).toLocaleString('es-ES', { useGrouping: 'always' });
const actor = (meta, playerId) => (meta?.actorName ? `[${meta.actorName}]` : `[Jugador ${playerId}]`);

// ─── Division membership of newly gained fiefs ────────────────────────────────

/**
 * Puts newly gained fiefs in one of the player's divisions: one that already borders
 * them and still has room under the señorío maximum (nearest capital first). With no
 * such division they stay free, so they can later found a new division.
 *
 * @returns {Promise<number|null>} the division joined, or null
 */
async function joinAdjacentDivision(client, playerId, hexes) {
    if (!hexes || hexes.length === 0) return null;
    const own = new Set(hexes);
    const neighbors = [...new Set(hexes.flatMap(h => h3.gridDisk(h, 1)))].filter(n => !own.has(n));

    const res = await client.query(`
        SELECT pd.id, pd.capital_h3,
               (SELECT COUNT(*)::int
                  FROM territory_details t2 JOIN h3_map m2 ON m2.h3_index = t2.h3_index
                 WHERE t2.division_id = pd.id AND m2.player_id = $1) AS fief_count
        FROM political_divisions pd
        WHERE pd.player_id = $1
          AND EXISTS (SELECT 1
                        FROM territory_details td JOIN h3_map m ON m.h3_index = td.h3_index
                       WHERE td.division_id = pd.id AND m.player_id = $1
                         AND td.h3_index = ANY($2::text[]))
    `, [playerId, neighbors]);
    if (res.rows.length === 0) return null;

    const rank = await DivisionModel.GetSenorioRank(client, await KingdomModel.GetPlayerCulture(client, playerId));
    const maxLimit = rank ? senorioMaxFiefs(rank) : Infinity;

    let best = null;
    let bestDist = Infinity;
    for (const div of res.rows) {
        if (div.fief_count + hexes.length > maxLimit) continue;
        let dist = Infinity;
        try { dist = h3.gridDistance(hexes[0], div.capital_h3); } catch (_) { /* incompatible cells */ }
        if (best === null || dist < bestDist) { best = div; bestDist = dist; }
    }
    if (!best) return null;

    await DivisionModel.AssignFiefsToDivision(client, best.id, hexes);
    return best.id;
}

// ─── Conquest right ───────────────────────────────────────────────────────────

/**
 * Another lord's fief can only be conquered if at least one neighbour is the
 * attacker's or free land (rivers don't count): a domain is eaten from its edges.
 */
async function hasConquestRight(client, playerId, h3_index) {
    const neighbors = h3.gridDisk(h3_index, 1).filter(n => n !== h3_index);
    const adj = await client.query(`
        SELECT COUNT(*)::int AS count FROM h3_map
        WHERE h3_index = ANY($1::text[])
          AND (player_id = $2 OR (player_id IS NULL AND terrain_type_id != $3))
    `, [neighbors, playerId, GAME_CONFIG.MAP.RIVER_TERRAIN_TYPE_ID]);
    return adj.rows[0].count > 0;
}

// ─── Realm refoundation ───────────────────────────────────────────────────────

/**
 * Makes `capitalHex` the realm capital of a player who had none (first fief, or back
 * from exile) and clears the exile. A player left with no division of its own also
 * gets an initial señorío over `hexes` (those still outside a division), like a new
 * realm: without one its fiefs would pay no taxes and it could never grow.
 * The boundary is written here with the same client, so the caller does nothing after COMMIT.
 *
 * @returns {Promise<number|null>} id of the señorío created, or null
 */
async function refoundRealm(client, playerId, capitalHex, hexes) {
    await KingdomModel.SetCapital(client, capitalHex, playerId);
    await KingdomModel.ClearExileStatus(client, playerId);

    const hasDivision = await client.query(`
        SELECT 1 FROM political_divisions pd
        WHERE pd.player_id = $1
          AND EXISTS (SELECT 1 FROM territory_details td JOIN h3_map m ON m.h3_index = td.h3_index
                       WHERE td.division_id = pd.id AND m.player_id = $1)
        LIMIT 1
    `, [playerId]);
    if (hasDivision.rows.length > 0) return null;

    const freeRes = await client.query(`
        SELECT m.h3_index FROM h3_map m
        LEFT JOIN territory_details td ON td.h3_index = m.h3_index
        WHERE m.player_id = $1 AND m.h3_index = ANY($2::text[]) AND td.division_id IS NULL
    `, [playerId, hexes]);
    const fiefs = freeRes.rows.map(r => r.h3_index);
    if (!fiefs.includes(capitalHex)) return null;

    const culture = await KingdomModel.GetPlayerCulture(client, playerId);
    const rank    = await DivisionModel.GetSenorioRank(client, culture);
    if (!rank) return null;

    const terrainRes = await client.query(`
        SELECT t.name AS terrain_name, COUNT(*) AS cnt
        FROM h3_map m JOIN terrain_types t ON m.terrain_type_id = t.terrain_type_id
        WHERE m.h3_index = ANY($1::text[])
        GROUP BY t.name ORDER BY cnt DESC LIMIT 1
    `, [fiefs]);
    const baseName = generateDivisionName(culture, capitalHex, terrainRes.rows[0]?.terrain_name ?? null);
    const name     = await getUniqueDivisionName(client, baseName, playerId);
    const division = await DivisionModel.CreateDivision(client, {
        player_id: playerId, name, noble_rank_id: rank.id, capital_h3: capitalHex,
    });
    if (!division) return null;
    await DivisionModel.AssignFiefsToDivision(client, division.id, fiefs, { onlyFree: true });

    const geojson = {
        type: 'Feature',
        properties: { division_id: division.id },
        geometry: { type: 'MultiPolygon', coordinates: h3.cellsToMultiPolygon(fiefs, true) },
    };
    await DivisionModel.UpdateBoundary(client, division.id, geojson);

    Logger.action(`[Jugador ${playerId}] señorío inicial "${name}" al refundar el reino (${fiefs.length} feudos)`, playerId);
    return division.id;
}

// ─── Claim (colonize a free hex) ──────────────────────────────────────────────

/**
 * Colonize a free hex. First territory (or exile refoundation) is free, becomes the
 * capital and also claims the colonizable ring-2 around it.
 *
 * @returns {Promise<{ isCapital: boolean, bonusHexes: string[], territoryNumber: number, cost: number, newGold: number }>}
 */
async function executeClaim(client, playerId, { h3_index }, meta = {}) {
    if (!h3_index) throw new GameActionError('Falta el territorio a colonizar.');

    const territoryCount   = await KingdomModel.GetTerritoryCount(client, playerId);
    const isFirstTerritory = territoryCount === 0;
    const isExiled         = await KingdomModel.GetPlayerExileStatus(client, playerId);
    const isFoundation     = isFirstTerritory || isExiled;

    const hex = await KingdomModel.GetHexForClaim(client, h3_index);
    if (!hex)                   throw new GameActionError('Hexágono no encontrado en el mapa.', 'NOT_FOUND');
    if (!hex.is_colonizable)    throw new GameActionError('No puedes colonizar este tipo de terreno.');
    if (hex.player_id !== null) throw new GameActionError('Este territorio ya está ocupado.');

    const playerRow = await KingdomModel.GetPlayerGoldForUpdate(client, playerId);
    if (!playerRow) throw new GameActionError('Jugador no encontrado.', 'NOT_FOUND');

    const cost = isFoundation ? 0 : CLAIM_COST_GOLD;
    if (Number(playerRow.gold) < cost) {
        throw new GameActionError(`Oro insuficiente: necesitas ${fmt(cost)} y tienes ${fmt(playerRow.gold)}.`);
    }

    if (!isFoundation) {
        const neighbors = h3.gridDisk(h3_index, 1).filter(n => n !== h3_index);
        const adj = await client.query(
            'SELECT COUNT(*)::int AS count FROM h3_map WHERE player_id = $1 AND h3_index = ANY($2::text[])',
            [playerId, neighbors]
        );
        if (adj.rows[0].count === 0) {
            throw new GameActionError('Debes colonizar territorios contiguos a los tuyos.');
        }
    }

    await KingdomModel.ClaimHex(client, h3_index, playerId);
    await KingdomModel.InsertTerritoryDetails(client, h3_index);
    await KingdomModel.DeductGold(client, playerId, cost);

    const bonusHexes = [];
    if (isFoundation) {
        const ring = h3.gridDisk(h3_index, 2).filter(n => n !== h3_index);
        const neighbors = await KingdomModel.GetColonizableNeighbors(client, ring);
        for (const neighbor of neighbors) {
            await KingdomModel.ClaimHex(client, neighbor.h3_index, playerId);
            await KingdomModel.InsertTerritoryDetails(client, neighbor.h3_index);
            bonusHexes.push(neighbor.h3_index);
        }
    }

    if (isFoundation) {
        // Capital, exile cleared and, with no division left, an initial señorío
        await refoundRealm(client, playerId, h3_index, [h3_index, ...bonusHexes]);
    } else {
        // New fiefs join a bordering division with room (so they pay taxes); otherwise they stay free
        await joinAdjacentDivision(client, playerId, [h3_index, ...bonusHexes]);
    }

    Logger.action(`${actor(meta, playerId)} colonizó ${h3_index}${isFoundation ? ` (capital) + ${bonusHexes.length} adyacentes` : ''}`, playerId);

    return {
        isCapital:       isFoundation,
        wasExiled:       isExiled,
        bonusHexes,
        territoryNumber: territoryCount + 1,
        cost,
        newGold:         Number(playerRow.gold) - cost,
    };
}

// ─── Characters on a conquered hex ────────────────────────────────────────────

/**
 * Enemy characters on a conquered hex: adults become captives of the conquering army,
 * minors flee to their capital (or vanish if they have none / it was this hex).
 */
async function captureCharactersOnConquest(client, h3_index, capturingArmyId, capturingPlayerId) {
    const charsRes = await client.query(
        `SELECT c.id, c.age, c.level, c.player_id
         FROM characters c
         WHERE c.h3_index = $1
           AND c.player_id != $2
           AND c.is_captive = FALSE
           AND c.health > 0`,
        [h3_index, capturingPlayerId]
    );
    for (const char of charsRes.rows) {
        if (char.age >= 16) {
            const ransom = 1000 * (char.level || 1);
            await client.query(
                `UPDATE characters
                 SET army_id                = $1,
                     is_captive             = TRUE,
                     captured_by_army_id    = $1,
                     destination            = NULL,
                     ransom_amount          = $2,
                     ransom_turns_remaining = 10,
                     personal_guard         = 0
                 WHERE id = $3`,
                [capturingArmyId, ransom, char.id]
            );
        } else {
            const capRes = await client.query('SELECT capital_h3 FROM players WHERE player_id = $1', [char.player_id]);
            const capital = capRes.rows[0]?.capital_h3;
            if (capital && capital !== h3_index) {
                await client.query('UPDATE characters SET h3_index = $1 WHERE id = $2', [capital, char.id]);
            } else {
                await client.query('DELETE FROM characters WHERE id = $1', [char.id]);
            }
        }
    }
}

// ─── Conquest of a fief (army vs. local militia) ──────────────────────────────

/**
 * An army standing on a foreign or free hex fights the local militia for it.
 * Victory or draw transfers the hex; a capital triggers the collapse cascade and a
 * division capital transfers its division. The conquest cooldown only applies to
 * fiefs owned by another player: free land can be taken turn after turn.
 *
 * @returns {Promise<Object>} result payload (result, losses, desglose, loot, …)
 */
async function executeFiefConquest(client, playerId, { army_id, h3_index }, meta = {}) {
    if (!army_id || !h3_index) throw new GameActionError('Faltan el ejército y el territorio.');

    const armyResult = await client.query(
        'SELECT army_id, name FROM armies WHERE army_id = $1 AND player_id = $2 AND h3_index = $3',
        [army_id, playerId, h3_index]
    );
    if (armyResult.rows.length === 0) {
        throw new GameActionError('No tienes ningún ejército en ese hexágono.', 'NOT_FOUND');
    }
    const armyName = armyResult.rows[0].name;

    const hexResult = await client.query(`
        SELECT m.player_id,
               m.terrain_type_id,
               COALESCE(td.custom_name, m.h3_index) AS fief_name,
               COALESCE(td.population, 200)         AS population,
               COALESCE(td.defense_level, 0)        AS defense_level,
               p.capital_h3
        FROM h3_map m
        LEFT JOIN territory_details td ON td.h3_index = m.h3_index
        LEFT JOIN players p ON p.player_id = m.player_id
        WHERE m.h3_index = $1
    `, [h3_index]);
    if (hexResult.rows.length === 0) throw new GameActionError('Hexágono no encontrado.', 'NOT_FOUND');
    const hex = hexResult.rows[0];
    if (hex.player_id === playerId) throw new GameActionError('Este territorio ya es tuyo.');
    const ownedByOther = hex.player_id !== null;
    // Taking another lord's fief is war: not during the truce (free land can still be claimed)
    if (ownedByOther && !isCampaignSeason()) {
        throw new GameActionError('Es tiempo de tregua: no puedes conquistar feudos de otros señores hasta las 08:00 (hora de España), cuando empieza la campaña.');
    }
    if (ownedByOther && !(await canPerformAction(client, army_id, 'conquer'))) {
        throw new GameActionError(
            'Este ejército no puede conquistar todavía el feudo de otro señor. Debe esperar a que termine su recuperación.',
            'COOLDOWN_ACTIVE'
        );
    }
    if (hex.terrain_type_id === GAME_CONFIG.MAP.RIVER_TERRAIN_TYPE_ID) {
        throw new GameActionError('No se puede conquistar un río. Construye un puente primero.');
    }

    // Adjacency, only for another lord's fief: at least one neighbour is the attacker's or
    // free land (rivers don't count), so a domain is eaten from its edges, fief by fief.
    // Free land has no such rule: an army standing on it can take it, even if it is an
    // enclave surrounded by another lord.
    if (ownedByOther && !(await hasConquestRight(client, playerId, h3_index))) {
        throw new GameActionError('Solo puedes conquistar el feudo de otro señor si linda con uno tuyo o con tierra libre.');
    }

    const enemyCheck = await client.query(
        'SELECT COUNT(*)::int AS count FROM armies WHERE h3_index = $1 AND (player_id != $2 OR player_id IS NULL)',
        [h3_index, playerId]
    );
    if (enemyCheck.rows[0].count > 0) {
        throw new GameActionError('Hay ejércitos enemigos en este hexágono. Atácalos primero.');
    }

    // Taking another lord's fief when not at war with them declares war and ends every treaty
    if (ownedByOther) {
        const protection = await newbieProtection.checkAttack(client, playerId, hex.player_id);
        if (!protection.ok) throw new GameActionError(protection.message);

        const RelationService = require('./RelationService.js');
        await RelationService.declareWarOnAttack(client, playerId, hex.player_id, {
            target: `el feudo ${hex.fief_name}`,
        });
        await newbieProtection.waiveOnAttack(client, playerId, hex.player_id);
    }

    const troopsBefore = await client.query(
        `SELECT t.troop_id, t.quantity, t.morale, t.stamina, t.force_rest,
                ut.unit_type_id, ut.name AS unit_name, ut.attack
         FROM troops t JOIN unit_types ut ON ut.unit_type_id = t.unit_type_id
         WHERE t.army_id = $1`,
        [army_id]
    );
    const troops = troopsBefore.rows;
    if (troops.length === 0) throw new GameActionError('El ejército no tiene tropas.');
    const snapshotBefore = new Map(troops.map(t => [t.troop_id, t.quantity]));

    // Attacker power
    let attackerPower = 0;
    let attackerTotal = 0;
    for (const t of troops) {
        const moraleFactor  = Math.max(0.5, parseFloat(t.morale) / 100);
        const staminaFactor = t.force_rest ? 0.5 : Math.max(0.1, parseFloat(t.stamina) / 100);
        attackerPower += t.quantity * t.attack * moraleFactor * staminaFactor;
        attackerTotal += t.quantity;
    }
    attackerPower *= (0.85 + Math.random() * 0.30);

    // Militia (single shared formula)
    const { militiaCount, defenderPower } = calcMilitiaPower(parseInt(hex.population) || 200, parseInt(hex.defense_level) || 0);

    const ratio  = attackerPower / (defenderPower || 1);
    const result = ratio >= 1.1 ? 'victory' : ratio <= 0.9 ? 'defeat' : 'draw';

    // Losses
    const { MILITIA_ROUT_RATIO, MILITIA_MAX_LOSS } = GAME_CONFIG.MILITARY;
    const attackerLossFraction = result !== 'victory'
        ? 0.20 + Math.random() * 0.15
        : ratio >= MILITIA_ROUT_RATIO ? 0
        : MILITIA_MAX_LOSS * Math.pow(1.1 / ratio, 2);
    const defenderLossFraction = result === 'defeat' ? 0.30 + Math.random() * 0.20 : 0.70 + Math.random() * 0.30;
    const attacker_losses = Math.min(attackerTotal, Math.floor(attackerTotal * attackerLossFraction));
    const defender_losses = Math.min(militiaCount, Math.floor(militiaCount * defenderLossFraction));

    if (attacker_losses > 0) {
        for (const t of troops) {
            const deduct = Math.min(t.quantity, Math.floor(attacker_losses * (t.quantity / attackerTotal)));
            if (deduct > 0) {
                await client.query('UPDATE troops SET quantity = quantity - $1 WHERE troop_id = $2', [deduct, t.troop_id]);
            }
        }
        await client.query('DELETE FROM troops WHERE army_id = $1 AND quantity <= 0', [army_id]);
        await ArmyModel.refreshDetectionRange(client, army_id);
    }
    const armyDestroyed = await CombatModel.deleteArmyIfEmpty(client, army_id);

    // Real per-unit losses (before − after)
    const troopsAfter = await client.query('SELECT troop_id, quantity FROM troops WHERE army_id = $1', [army_id]);
    const snapshotAfter = new Map(troopsAfter.rows.map(t => [t.troop_id, t.quantity]));
    const desgloseAtacante = troops.map(t => ({
        nombre:   t.unit_name,
        perdidos: snapshotBefore.get(t.troop_id) - (snapshotAfter.get(t.troop_id) ?? 0),
    }));
    const desglose = {
        Atacante: desgloseAtacante,
        Milicia:  [{ nombre: 'Milicia del Feudo', perdidos: defender_losses }],
    };

    // Troop experience: (militia killed × 1 + own dead × 2) shared among survivors
    const expTotal = defender_losses + attacker_losses * 2;
    const totalSurvivors = troopsAfter.rows.reduce((s, r) => s + parseInt(r.quantity), 0);
    const experience_gained = (expTotal > 0 && totalSurvivors > 0)
        ? Math.round(expTotal / totalSurvivors * 100) / 100
        : 0;
    if (experience_gained > 0) {
        await client.query(
            'UPDATE troops SET experience = LEAST(100.00, experience + $1) WHERE army_id = $2',
            [experience_gained, army_id]
        );
    }

    // Territorial outcome
    const previousOwner = hex.player_id;
    const conquered = result === 'victory' || result === 'draw';
    let cascadedFiefs = [];
    let isCapital = false;
    let realmRefounded = false;
    if (conquered) {
        // Lazy require: resistance_system → CombatService → gameActions (cycle at load time)
        const { addConquestResistance } = require('../logic/resistance_system');

        await client.query('UPDATE h3_map SET player_id = $1 WHERE h3_index = $2', [playerId, h3_index]);
        await addConquestResistance(client, h3_index, playerId, previousOwner);
        const td = await client.query('SELECT 1 FROM territory_details WHERE h3_index = $1', [h3_index]);
        if (td.rows.length === 0) await KingdomModel.InsertTerritoryDetails(client, h3_index);
        await client.query('UPDATE territory_details SET grace_turns = $1 WHERE h3_index = $2', [GRACE_TURNS_DEFAULT, h3_index]);
        // Comarcas do not change with conquests. A conquered fief leaves the loser's comarca but
        // remembers it (origin_division_id); when the lord of that comarca retakes it, it returns.
        // A fief that had no comarca may join a bordering one of the conqueror's.
        // A division capital is handled below: its whole division changes hands.
        const isDivisionCapital = previousOwner !== null && (await client.query(
            'SELECT 1 FROM political_divisions WHERE player_id = $1 AND capital_h3 = $2',
            [previousOwner, h3_index]
        )).rows.length > 0;
        if (!isDivisionCapital) {
            const { rows: [fiefDiv] } = await client.query(`
                SELECT td.division_id, td.origin_division_id,
                       cur.player_id  AS division_owner,
                       orig.player_id AS origin_owner
                FROM territory_details td
                LEFT JOIN political_divisions cur  ON cur.id  = td.division_id
                LEFT JOIN political_divisions orig ON orig.id = td.origin_division_id
                WHERE td.h3_index = $1
            `, [h3_index]);
            // The comarca it belongs to "by right": the one it remembers, else its current one
            // when that is the loser's
            const originId = fiefDiv?.origin_division_id
                ?? (fiefDiv?.division_id && fiefDiv.division_owner !== playerId ? fiefDiv.division_id : null);
            const originOwner = fiefDiv?.origin_division_id ? fiefDiv.origin_owner : fiefDiv?.division_owner;

            if (fiefDiv?.division_id && fiefDiv.division_owner === playerId) {
                // Already in one of the conqueror's comarcas: nothing changes
            } else if (originId && originOwner === playerId) {
                // Taking back our own land: it returns to its comarca
                await client.query(
                    'UPDATE territory_details SET division_id = $1, origin_division_id = NULL WHERE h3_index = $2',
                    [originId, h3_index]
                );
            } else if (originId) {
                await client.query(
                    'UPDATE territory_details SET division_id = NULL, origin_division_id = $1 WHERE h3_index = $2',
                    [originId, h3_index]
                );
            } else {
                await client.query('UPDATE territory_details SET division_id = NULL WHERE h3_index = $1', [h3_index]);
                await joinAdjacentDivision(client, playerId, [h3_index]);
            }
        }
        await captureCharactersOnConquest(client, h3_index, army_id, playerId);

        const worldRow = await client.query('SELECT current_turn FROM world_state LIMIT 1');
        const turn = worldRow.rows[0]?.current_turn ?? 0;

        if (previousOwner !== null) {
            const attackerNameRes = await client.query('SELECT display_name FROM players WHERE player_id = $1', [playerId]);
            const attackerName = attackerNameRes.rows[0]?.display_name ?? 'Un enemigo';
            const desgloseLines = desgloseAtacante
                .filter(u => u.perdidos > 0)
                .map(u => `  • ${u.nombre}: ${fmt(u.perdidos)} bajas`)
                .join('\n');
            const combatBody = [
                `**Bajas del atacante:** ${fmt(attacker_losses)} de ${fmt(attackerTotal)} tropas`,
                desgloseLines || null,
                `**Milicia local:** ${fmt(defender_losses)} de ${fmt(militiaCount)} milicianos abatidos`,
            ].filter(Boolean).join('\n');
            const [lat, lng] = h3.cellToLatLng(h3_index);
            await NotificationService.createSystemNotification(
                previousOwner, 'Militar',
                `**Feudo perdido: ${hex.fief_name}**\n\n` +
                `Los ejércitos de **${attackerName}** (${armyName}) han asaltado y tomado **${hex.fief_name}**.\n\n` +
                combatBody + '\n\n' +
                `El territorio ha caído. Reagrupad vuestras huestes y recuperad lo que es vuestro.\n${lat.toFixed(3)}, ${lng.toFixed(3)} (${h3_index})`,
                turn
            );
        }

        isCapital = previousOwner !== null && hex.capital_h3 === h3_index;
        if (isCapital) {
            cascadedFiefs = await processCapitalCollapse(client, h3_index, playerId, previousOwner, turn);
        } else if (previousOwner !== null) {
            // Capital of a division (not of the realm): the division and its fiefs change hands
            const divRes = await client.query(
                'SELECT id FROM political_divisions WHERE player_id = $1 AND capital_h3 = $2',
                [previousOwner, h3_index]
            );
            if (divRes.rows.length > 0) {
                const divId = divRes.rows[0].id;
                await client.query('UPDATE political_divisions SET player_id = $1 WHERE id = $2', [playerId, divId]);
                await client.query(`
                    UPDATE h3_map SET player_id = $1
                    WHERE h3_index IN (SELECT h3_index FROM territory_details WHERE division_id = $2)
                      AND player_id = $3
                `, [playerId, divId, previousOwner]);
            }
        }

        // An exiled conqueror (no capital) rebuilds its realm on the fief it has just taken
        if (await KingdomModel.GetPlayerExileStatus(client, playerId)) {
            await refoundRealm(client, playerId, h3_index, [h3_index]);
            realmRefounded = true;
        }
    }

    // Cooldown after attacking another player's fief, whatever the outcome (if the army still exists).
    // A supplied army settles faster: it advances along its supply line.
    if (ownedByOther && !armyDestroyed) {
        const { supplied } = await getArmySupply(client, h3_index, playerId);
        await applyCooldown(client, army_id, 'conquer', supplied ? GAME_CONFIG.MILITARY.SUPPLY_CONQUER_COOLDOWN : undefined);
    }

    let loot = null;
    if (conquered && !armyDestroyed) {
        loot = await processConquestLoot(client, army_id, h3_index);
    }

    Logger.action(
        `${actor(meta, playerId)} conquista de ${h3_index}: ${result}${isCapital ? ` [CAPITAL, cascada: ${cascadedFiefs.length}]` : ''}`,
        playerId,
        { h3_index, result, attacker_losses, defender_losses, previous_owner: previousOwner }
    );

    return {
        result,
        fief_name:           hex.fief_name,
        previous_owner:      previousOwner,
        attacker_total:      attackerTotal,
        attacker_losses,
        defender_losses,
        militia_count:       militiaCount,
        desglose,
        experience_gained,
        territory_claimed:   conquered,
        is_capital_conquest: isCapital,
        cascaded_fiefs:      cascadedFiefs.length,
        realm_refounded:     realmRefounded,
        army_destroyed:      armyDestroyed,
        loot,
    };
}

// ─── Move order ───────────────────────────────────────────────────────────────

/**
 * Give an army a destination. The A* route is saved and the turn engine walks it,
 * spending stamina per hex like any other army.
 */
async function executeMoveOrder(client, playerId, { army_id, target_h3 }, meta = {}) {
    if (!army_id || !target_h3) throw new GameActionError('Faltan el ejército y el destino.');

    const armyRes = await client.query(
        'SELECT army_id, name, h3_index, player_id, is_garrison FROM armies WHERE army_id = $1',
        [army_id]
    );
    const army = armyRes.rows[0];
    if (!army) throw new GameActionError('Ejército no encontrado.', 'NOT_FOUND');
    if (army.player_id !== playerId) throw new GameActionError('No tienes permiso para mover este ejército.', 'FORBIDDEN');
    if (army.is_garrison) {
        throw new GameActionError('Las tropas acuarteladas no pueden moverse. Forman parte de la guarnición del territorio.');
    }

    const distance = h3.gridDistance(army.h3_index, target_h3);
    const MAX_DISTANCE = GAME_CONFIG.MAP.MAX_MOVEMENT_DISTANCE;
    if (distance > MAX_DISTANCE) {
        throw new GameActionError(`Destino demasiado lejano (${distance} hexágonos, máximo ${MAX_DISTANCE}).`);
    }

    const route = await ArmySimulationService.calculateAndSaveRoute(army_id, target_h3, client);
    if (!route.success) {
        throw new GameActionError(route.message || 'No se pudo calcular la ruta hacia ese destino.');
    }

    Logger.action(
        `${actor(meta, playerId)} destino fijado para "${army.name}": ${army.h3_index} → ${target_h3} (${route.steps} pasos)`,
        playerId,
        { army_id, from: army.h3_index, to: target_h3, distance, steps: route.steps }
    );

    return { army_name: army.name, from: army.h3_index, to: target_h3, distance, steps: route.steps, path: route.path };
}

// ─── Worker destination ───────────────────────────────────────────────────────

/** Send a worker walking (straight line, its speed per turn) to a hex. */
async function executeWorkerDestination(client, playerId, { worker_id, destination_h3 }, meta = {}) {
    if (!worker_id || !destination_h3) throw new GameActionError('Faltan el trabajador y el destino.');

    const worker = await WorkerModel.GetWorkerById(client, playerId, worker_id);
    if (!worker) throw new GameActionError('Trabajador no encontrado o no te pertenece.', 'NOT_FOUND');
    if (worker.h3_index === destination_h3) throw new GameActionError('El destino debe ser distinto del origen.');

    const result = await WorkerModel.SetHexDestination(client, playerId, worker_id, destination_h3);
    if (result.rowCount === 0) throw new GameActionError('No se pudo establecer el destino.');

    Logger.action(`${actor(meta, playerId)} trabajador #${worker_id} (${worker.h3_index}) → ${destination_h3}`, playerId,
        { worker_id, from_h3: worker.h3_index, destination_h3 });
    return { from: worker.h3_index, to: destination_h3 };
}

// ─── Farm upgrade ─────────────────────────────────────────────────────────────

async function executeFarmUpgrade(client, playerId, { h3_index }, meta = {}) {
    const owner = await KingdomModel.CheckTerritoryOwnership(client, h3_index);
    if (owner?.player_id !== playerId) throw new GameActionError('No posees este territorio.', 'FORBIDDEN');

    const territory = await KingdomModel.GetTerritoryForUpgrade(client, h3_index);
    if (!territory) throw new GameActionError('Territorio no encontrado.', 'NOT_FOUND');

    const validationError = infrastructure.validateUpgrade('farm', territory);
    if (validationError) throw new GameActionError(validationError);

    const currentLevel = territory.farm_level || 0;
    const cost = infrastructure.calculateFarmUpgradeCost(currentLevel, CONFIG);

    const player = await KingdomModel.GetPlayerGoldForUpdate(client, playerId);
    if (Number(player.gold) < cost) {
        throw new GameActionError(`Oro insuficiente: la mejora cuesta ${fmt(cost)} y tienes ${fmt(player.gold)}.`);
    }

    await KingdomModel.ApplyUpgrade(client, h3_index, playerId, 'farm', currentLevel + 1, cost);
    Logger.action(`${actor(meta, playerId)} mejoró la granja de ${h3_index} al nivel ${currentLevel + 1}`, playerId);

    return { new_level: currentLevel + 1, gold_spent: cost, new_gold: Number(player.gold) - cost };
}

// ─── Proclaim a division (Señorío) ────────────────────────────────────────────

/**
 * Proclaim a division from contiguous free fiefs around a capital with a fortress.
 * If `fiefs` is omitted, the contiguous block around the capital is used (BFS up to the
 * rank's maximum), which is what the proclamation form proposes to a player.
 * The caller regenerates the boundary (MapService.generateDivisionBoundary) after COMMIT.
 */
async function executeProclaimDivision(client, playerId, { capital_h3, fiefs = null, name = null }, meta = {}) {
    if (!capital_h3) throw new GameActionError('Falta la capital de la comarca.');

    const owner = await client.query('SELECT player_id FROM h3_map WHERE h3_index = $1', [capital_h3]);
    if (!owner.rows[0] || owner.rows[0].player_id !== playerId) {
        throw new GameActionError('No posees el feudo capital.', 'FORBIDDEN');
    }
    if (!(await DivisionModel.HasFortress(client, capital_h3))) {
        throw new GameActionError('La capital debe tener una fortaleza terminada.');
    }

    const playerCulture = await KingdomModel.GetPlayerCulture(client, playerId);
    const senorioRank = await DivisionModel.GetSenorioRank(client, playerCulture);
    if (!senorioRank) throw new Error('Configuración de rangos no encontrada');

    const minRequired = senorioRank.min_fiefs_required ?? 1;
    const maxLimit    = senorioMaxFiefs(senorioRank);

    let fiefList = fiefs;
    if (!Array.isArray(fiefList) || fiefList.length === 0) {
        const free = await DivisionModel.GetPlayerFreeFiefs(client, playerId);
        fiefList = findContiguousFiefs(new Set(free.map(f => f.h3_index)), capital_h3, maxLimit);
    }
    if (!fiefList.includes(capital_h3)) {
        throw new GameActionError('La capital debe estar incluida en la lista de feudos.');
    }
    if (fiefList.length < minRequired) {
        throw new GameActionError(`Una comarca requiere al menos ${minRequired} territorios (hay ${fiefList.length}).`);
    }
    if (fiefList.length > maxLimit) {
        throw new GameActionError(`Una comarca no puede tener más de ${maxLimit} territorios.`);
    }

    // All fiefs still free and owned (throws with a readable message otherwise)
    try {
        await DivisionModel.LockAndVerifyFiefs(client, fiefList, playerId);
    } catch (err) {
        throw new GameActionError(err.message);
    }

    // Contiguity: no islands
    const reachable = findContiguousFiefs(new Set(fiefList), capital_h3, fiefList.length);
    if (reachable.length !== fiefList.length) {
        throw new GameActionError('Los feudos seleccionados no forman un territorio continuo (hay islas).');
    }

    let baseName;
    if (typeof name === 'string' && name.trim().length > 0) {
        const nameError = validateName(name, NAME_RULES.division);
        if (nameError) throw new GameActionError(nameError);
        baseName = name.trim();
    } else {
        const terrainRows = await client.query(`
            SELECT t.name AS terrain_name, COUNT(*) AS cnt
            FROM h3_map m
            JOIN terrain_types t ON m.terrain_type_id = t.terrain_type_id
            WHERE m.h3_index = ANY($1::text[])
            GROUP BY t.name
            ORDER BY cnt DESC
            LIMIT 1
        `, [fiefList]);
        baseName = generateDivisionName(playerCulture, capital_h3, terrainRows.rows[0]?.terrain_name ?? null);
    }
    const divisionName = await getUniqueDivisionName(client, baseName, playerId);

    const division = await DivisionModel.CreateDivision(client, {
        player_id:     playerId,
        name:          divisionName,
        noble_rank_id: senorioRank.id,
        capital_h3,
    });
    if (!division) throw new GameActionError(`No se pudo crear la comarca "${divisionName}".`, 'CONFLICT');

    await DivisionModel.AssignFiefsToDivision(client, division.id, fiefList, { onlyFree: true });

    Logger.action(`${actor(meta, playerId)} proclamó la comarca "${divisionName}" (capital ${capital_h3}, ${fiefList.length} feudos)`, playerId);

    // Milestone: keep a permanent record in the player's notifications
    const [capLat, capLng] = h3.cellToLatLng(capital_h3);
    await NotificationService.createSystemNotification(
        playerId, 'General',
        `**Comarca proclamada: ${divisionName}**\n\n` +
        `Has proclamado **${divisionName}** con **${fiefList.length} territorios**.\n\n` +
        `Cada territorio puede aportar ahora hasta 400 reclutas y la felicidad sube un 10 %. ` +
        `El tributo de la comarca se cobra el día 10 de cada mes.\n` +
        `Capital: ${capLat.toFixed(3)}, ${capLng.toFixed(3)} (${capital_h3})`
    );

    return { division, fiefCount: fiefList.length, baseName, nameChanged: divisionName !== baseName, senorioRank };
}

// ─── Merge armies ─────────────────────────────────────────────────────────────

/**
 * Every other army of the player on h3_index joins army_id: provisions add up, troops
 * of the same type merge with stats weighted by quantity, cooldowns are inherited,
 * the first commander moves over if the host has none.
 *
 * @returns {Promise<{ hostName: string, dissolved: number[] }>}
 */
async function executeMergeArmies(client, playerId, { army_id, h3_index }, meta = {}) {
    if (!army_id || !h3_index) throw new GameActionError('Faltan parámetros: army_id, h3_index');
    army_id = Number(army_id);

    // 1. Host army belongs to the player and stands on h3_index
    const hostResult = await client.query(
        `SELECT army_id, name, gold_provisions, food_provisions, wood_provisions
         FROM armies WHERE army_id = $1 AND player_id = $2 AND h3_index = $3`,
        [army_id, playerId, h3_index]
    );
    if (hostResult.rows.length === 0) {
        throw new GameActionError('Ejército anfitrión no encontrado o posición incorrecta', 'NOT_FOUND');
    }
    const host = hostResult.rows[0];

    // 2. The player's other armies on the cell
    const others = (await ArmyModel.GetArmiesAtHexForMerge(client, h3_index, playerId, army_id)).rows;
    if (others.length === 0) {
        throw new GameActionError('No hay otros ejércitos propios en esta casilla para fusionar');
    }
    const dissolveIds = others.map(a => a.army_id);

    // 3. Provisions
    const goldSum = others.reduce((s, a) => s + parseFloat(a.gold_provisions || 0), 0);
    const foodSum = others.reduce((s, a) => s + parseFloat(a.food_provisions || 0), 0);
    const woodSum = others.reduce((s, a) => s + parseFloat(a.wood_provisions || 0), 0);
    await client.query(
        `UPDATE armies
         SET gold_provisions = gold_provisions + $1,
             food_provisions = food_provisions + $2,
             wood_provisions = wood_provisions + $3
         WHERE army_id = $4`,
        [goldSum, foodSum, woodSum, army_id]
    );

    // 4. Troops: weighted average per unit_type_id
    const allTroops = (await ArmyModel.GetTroopsByArmies(client, [army_id, ...dissolveIds])).rows;
    const byType = {};
    for (const t of allTroops) (byType[t.unit_type_id] ??= []).push(t);

    for (const [unit_type_id, rows] of Object.entries(byType)) {
        const totalQty = rows.reduce((s, r) => s + parseInt(r.quantity), 0);
        const wExp     = Math.round(rows.reduce((s, r) => s + parseFloat(r.experience) * parseInt(r.quantity), 0) / totalQty * 100) / 100;
        const wMorale  = Math.round(rows.reduce((s, r) => s + parseFloat(r.morale)     * parseInt(r.quantity), 0) / totalQty * 100) / 100;
        const wStamina = Math.round(rows.reduce((s, r) => s + parseFloat(r.stamina)    * parseInt(r.quantity), 0) / totalQty * 100) / 100;
        // If any group was on forced rest, the merged group inherits it
        const hasForceRest = rows.some(r => r.force_rest);
        const hostTroop = rows.find(r => parseInt(r.army_id) === army_id);

        if (hostTroop) {
            await client.query(
                `UPDATE troops
                 SET quantity = $1, experience = $2, morale = $3, stamina = $4, force_rest = $5
                 WHERE army_id = $6 AND unit_type_id = $7`,
                [totalQty, wExp, wMorale, wStamina, hasForceRest, army_id, parseInt(unit_type_id)]
            );
        } else {
            // The host has no such unit: move one row of a dissolved army over
            await client.query(
                `UPDATE troops
                 SET army_id = $1, quantity = $2, experience = $3, morale = $4, stamina = $5, force_rest = $6
                 WHERE troop_id = $7`,
                [army_id, totalQty, wExp, wMorale, wStamina, hasForceRest, rows[0].troop_id]
            );
        }
    }

    // 4b. The host keeps the cooldowns of the armies it absorbs
    await inheritCooldowns(client, dissolveIds, army_id);

    // 5. Remaining troops of the dissolved armies (moved rows already belong to the host)
    await client.query('DELETE FROM troops WHERE army_id = ANY($1::int[])', [dissolveIds]);

    // 5b. Commanders: the first one moves to the host if it has none, the rest are released
    const hostCmd = await client.query('SELECT 1 FROM characters WHERE army_id = $1 LIMIT 1', [army_id]);
    if (hostCmd.rows.length === 0) {
        await client.query(
            `UPDATE characters SET army_id = $1
             WHERE id = (SELECT id FROM characters WHERE army_id = ANY($2::int[]) ORDER BY id LIMIT 1)`,
            [army_id, dissolveIds]
        );
    }
    await client.query('UPDATE characters SET army_id = NULL WHERE army_id = ANY($1::int[])', [dissolveIds]);

    // 6. Routes and dissolved armies
    await client.query('DELETE FROM army_routes WHERE army_id = ANY($1::int[])', [dissolveIds]);
    await client.query('DELETE FROM armies WHERE army_id = ANY($1::int[])', [dissolveIds]);

    // 7. Detection range cache of the host
    await ArmyModel.refreshDetectionRange(client, army_id);

    Logger.action(`${actor(meta, playerId)} fusionó ${others.length} ejércitos en "${host.name}" (${h3_index})`,
        playerId, { host_army_id: army_id, dissolved: dissolveIds });

    return { hostName: host.name, dissolved: dissolveIds };
}

// ─── HTTP helper ──────────────────────────────────────────────────────────────

/** HTTP status for a GameActionError code. */
function statusFor(error) {
    switch (error?.code) {
        case 'NOT_FOUND': return 404;
        case 'FORBIDDEN': return 403;
        case 'CONFLICT':  return 409;
        default:          return 400;
    }
}

module.exports = {
    CLAIM_COST_GOLD,
    executeClaim,
    executeFiefConquest,
    executeMoveOrder,
    executeWorkerDestination,
    executeFarmUpgrade,
    executeProclaimDivision,
    joinAdjacentDivision,
    refoundRealm,
    hasConquestRight,
    executeMergeArmies,
    captureCharactersOnConquest,
    statusFor,
};
