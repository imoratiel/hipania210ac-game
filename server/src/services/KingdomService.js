const { Logger, logGameEvent } = require('../utils/logger');
const { publicError, isPublic, publicMessage } = require('../utils/publicError');
const { initializePlayer } = require('../logic/playerInit.js');
const { isProfane } = require('../utils/profanityFilter.js');
const KingdomModel = require('../models/KingdomModel.js');
const { CONFIG } = require('../config.js');
const GAME_CONFIG = require('../config/constants.js');
const { getPopulationCap } = require('../config/gameFunctions.js');
const infrastructure = require('../logic/infrastructure.js');
const DivisionModel = require('../models/DivisionModel.js');
const pool = require('../../db.js');
const cache = require('./CacheService.js');
const { executeConstruction, executeBuildingUpgrade, GameActionError } = require('./gameActions.js');
const { executeClaim, executeFiefConquest, executeFarmUpgrade, statusFor } = require('./territoryActions.js');


class KingdomService {
    async StartExploration(req, res) {
        // DISABLED: exploration temporarily disabled
        return res.status(503).json({ success: false, message: 'La exploración de recursos está temporalmente desactivada.' });
        const client = await pool.connect(); // eslint-disable-line no-unreachable
        try {
            const { h3_index } = req.body;
            const player_id = req.user.player_id;

            await client.query('BEGIN');

            const territory = await KingdomModel.CheckTerritoryOwnership(client, h3_index);
            if (territory?.player_id !== player_id) {
                await client.query('ROLLBACK');
                return res.status(403).json({ success: false, message: 'No posees este territorio' });
            }

            const exploration = await KingdomModel.GetExplorationStatus(client, h3_index);
            if (exploration.discovered_resource !== null || exploration.exploration_end_turn !== null) {
                await client.query('ROLLBACK');
                return res.status(400).json({ success: false, message: 'Exploración ya realizada o en curso' });
            }

            const player = await KingdomModel.GetPlayerGold(client, player_id);
            const cost = CONFIG.exploration.gold_cost;
            if (player.gold < cost) {
                await client.query('ROLLBACK');
                return res.status(400).json({ success: false, message: 'Oro insuficiente' });
            }

            const world = await KingdomModel.GetCurrentTurn(client);
            const end_turn = world.current_turn + CONFIG.exploration.turns_required;

            await KingdomModel.StartExploration(client, h3_index, player_id, cost, end_turn);
            await client.query('COMMIT');

            logGameEvent(`[EXPLORACIÓN] Jugador ${player_id} inició exploración en ${h3_index}`);

            const updated = await KingdomModel.GetPlayerGold(client, player_id);
            res.json({
                success: true,
                message: `Exploración iniciada, finaliza en turno ${end_turn}`,
                exploration_end_turn: end_turn,
                new_gold_balance: updated.gold,
                gold_spent: cost
            });
        } catch (error) {
            await client.query('ROLLBACK');
            Logger.error(error, { endpoint: '/territory/explore', method: 'POST', userId: req.user?.player_id, payload: req.body });
            res.status(500).json({ success: false, message: 'Error al explorar el territorio' });
        } finally {
            client.release();
        }
    }
    async UpgradeBuilding(req, res) {
        const client = await pool.connect();
        try {
            const { h3_index, building_type } = req.body;
            const player_id = req.user.player_id;

            if (!infrastructure.isUpgradableType(building_type)) {
                return res.status(400).json({ success: false, message: 'Tipo de mejora no válido' });
            }

            await client.query('BEGIN');

            const territory_owner = await KingdomModel.CheckTerritoryOwnership(client, h3_index);
            if (territory_owner?.player_id !== player_id) {
                await client.query('ROLLBACK');
                return res.status(403).json({ success: false, message: 'No posees este territorio' });
            }

            const territory = await KingdomModel.GetTerritoryForUpgrade(client, h3_index);
            const validation_error = infrastructure.validateUpgrade(building_type, territory);
            if (validation_error) {
                await client.query('ROLLBACK');
                return res.status(400).json({ success: false, message: validation_error });
            }

            const current_level = territory[`${building_type}_level`] || 0;
            const cost = infrastructure.calculateUpgradeCost(building_type, current_level, CONFIG);

            // Lock the player row so concurrent requests cannot spend the same gold twice
            const player = await KingdomModel.GetPlayerGoldForUpdate(client, player_id);
            if (!player || Number(player.gold) < cost) {
                await client.query('ROLLBACK');
                return res.status(400).json({ success: false, message: 'Oro insuficiente' });
            }

            await KingdomModel.ApplyUpgrade(client, h3_index, player_id, building_type, current_level + 1, cost);
            await client.query('COMMIT');

            logGameEvent(`[INFRAESTRUCTURA] Jugador ${player_id} mejoró ${building_type} en ${h3_index}`);
            res.json({
                success: true,
                message: `Mejora completada: nivel ${current_level + 1}`,
                old_level: current_level,
                new_level: current_level + 1,
                new_gold_balance: Number(player.gold) - cost,
            });
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            Logger.error(error, { endpoint: '/territory/upgrade', method: 'POST', userId: req.user?.player_id, payload: req.body });
            res.status(500).json({ success: false, message: 'Error al mejorar la infraestructura' });
        } finally {
            client.release();
        }
    }
    async GetBuildings(req, res) {
        const client = await pool.connect();
        try {
            const culture_id = await KingdomModel.GetPlayerCulture(client, req.user.player_id);
            const buildings = await KingdomModel.GetAllBuildings(client, culture_id);
            res.json({ success: true, buildings });
        } catch (error) {
            Logger.error(error, { endpoint: '/territory/buildings', method: 'GET', userId: req.user?.player_id });
            res.status(500).json({ success: false, message: 'Error al obtener catálogo de edificios' });
        } finally {
            client.release();
        }
    }
    async ConstructBuilding(req, res) {
        const client = await pool.connect();
        try {
            const { h3_index, building_id } = req.body;
            const player_id = req.user.player_id;

            await client.query('BEGIN');
            const result = await executeConstruction(client, player_id, { h3_index, building_id });
            await client.query('COMMIT');

            const updated = await KingdomModel.GetPlayerGold(client, player_id);
            res.json({ success: true, ...result, new_gold_balance: Number(updated?.gold ?? 0) });
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            if (error instanceof GameActionError) {
                return res.status(400).json({ success: false, message: error.message });
            }
            Logger.error(error, { endpoint: '/territory/construct', method: 'POST', userId: req.user?.player_id, payload: req.body });
            res.status(500).json({ success: false, message: 'Error al iniciar construcción' });
        } finally {
            client.release();
        }
    }
    async RepairBuilding(req, res) {
        const client = await pool.connect();
        try {
            const { h3_index } = req.body;
            const player_id = req.user.player_id;
            if (!h3_index) return res.status(400).json({ success: false, message: 'h3_index requerido' });

            await client.query('BEGIN');

            // Ownership check
            const owner = await KingdomModel.CheckTerritoryOwnership(client, h3_index);
            if (owner?.player_id !== player_id) {
                await client.query('ROLLBACK');
                return res.status(403).json({ success: false, message: 'No posees este territorio' });
            }

            // Get building with conservation and gold_cost
            const fbResult = await client.query(`
                SELECT fb.conservation, b.gold_cost
                FROM fief_buildings fb
                JOIN buildings b ON fb.building_id = b.id
                WHERE fb.h3_index = $1 AND fb.is_under_construction = FALSE
            `, [h3_index]);
            if (fbResult.rows.length === 0) {
                await client.query('ROLLBACK');
                return res.status(404).json({ success: false, message: 'No hay edificio construido en este feudo' });
            }
            const { conservation, gold_cost } = fbResult.rows[0];
            if (conservation >= 100) {
                await client.query('ROLLBACK');
                return res.status(400).json({ success: false, message: 'El edificio ya está en perfecto estado' });
            }

            const repair_cost = Math.ceil((100 - conservation) / 100 * gold_cost);
            const player = await KingdomModel.GetPlayerGold(client, player_id);
            if ((player?.gold ?? 0) < repair_cost) {
                await client.query('ROLLBACK');
                return res.status(400).json({ success: false, message: `Oro insuficiente. Necesitas ${repair_cost} 💰` });
            }

            await KingdomModel.DeductGold(client, player_id, repair_cost);
            await KingdomModel.RepairBuilding(client, h3_index);
            await client.query('COMMIT');

            Logger.action(`[ACTION] Jugador ${player_id} reparó edificio en ${h3_index} (-${repair_cost}💰)`);
            res.json({ success: true, message: `Edificio reparado (-${repair_cost} 💰)`, repair_cost });
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            Logger.error(error, { endpoint: '/territory/repair-building', method: 'POST', userId: req.user?.player_id });
            res.status(500).json({ success: false, message: 'Error al reparar el edificio' });
        } finally {
            client.release();
        }
    }
    async UpgradeFiefBuilding(req, res) {
        const client = await pool.connect();
        const player_id = req.user.player_id;
        try {
            await client.query('BEGIN');
            const r = await executeBuildingUpgrade(client, player_id, { h3_index: req.body?.h3_index });
            await client.query('COMMIT');
            res.json({ success: true, message: r.message, building_name: r.building_name, turns: r.turns });
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            if (error instanceof GameActionError) {
                return res.status(statusFor(error)).json({ success: false, message: error.message });
            }
            Logger.error(error, { endpoint: '/territory/upgrade-building', method: 'POST', userId: player_id, payload: req.body });
            res.status(500).json({ success: false, message: 'Error al iniciar ampliación' });
        } finally {
            client.release();
        }
    }
    async GetMyFiefs(req, res) {
        try {
            const page         = Math.max(1, parseInt(req.query.page)  || 1);
            const limit        = Math.min(500, Math.max(1, parseInt(req.query.limit) || 10));
            const filter_name     = (req.query.filter_name     || '').trim();
            const filter_division = (req.query.filter_division || '').trim();
            const filter_maxpop = req.query.filter_maxpop != null && req.query.filter_maxpop !== ''
                ? parseInt(req.query.filter_maxpop) : null;
            const sort_field = (req.query.sort_field || '').trim();
            const sort_dir   = req.query.sort_dir === 'desc' ? 'desc' : 'asc';

            const { rows, total } = await KingdomModel.GetMyFiefs(req.user.player_id, {
                page, limit, filter_name, filter_maxpop, filter_division, sort_field, sort_dir
            });

            const fiefs = rows.map(row => {
                const is_capital = (row.h3_index === row.capital_h3);
                return {
                    ...row,
                    is_capital,
                    pop_cap: getPopulationCap(row.terrain_name, is_capital),
                    fief_building: row.fief_building_id ? {
                        id: row.fief_building_id,
                        name: row.fief_building_name,
                        type_name: row.fief_building_type_name,
                        is_under_construction: row.fief_building_constructing,
                        turns_left: row.fief_building_constructing ? row.fief_building_turns_left : null,
                        conservation: row.fief_building_conservation ?? 100,
                        repair_cost: Math.ceil((100 - (row.fief_building_conservation ?? 100)) / 100 * (row.fief_building_gold_cost ?? 0)),
                        upgrade: (!row.fief_building_constructing && row.upgrade_building_id) ? {
                            id:        row.upgrade_building_id,
                            name:      row.upgrade_building_name,
                            gold_cost: row.upgrade_gold_cost,
                            turns:     row.upgrade_turns
                        } : null,
                    } : null,
                    can_recruit: is_capital || (
                        !!row.fief_building_id &&
                        !row.fief_building_constructing &&
                        (row.fief_building_type_name || '').toLowerCase() === 'military'
                    ),
                };
            });

            res.json({ success: true, fiefs, total, page, limit });
        } catch (error) {
            Logger.error(error, { endpoint: '/game/my-fiefs', method: 'GET', userId: req.user?.player_id });
            res.status(500).json({ success: false, message: 'Error al obtener feudos' });
        }
    }
    async GetCapital(req, res) {
        try {
            const row = await KingdomModel.GetCapital(req.user.player_id);
            const isExiled = row?.is_exiled ?? false;
            if (!row || (!row.capital_h3 && !isExiled)) {
                return res.status(200).json({ success: false, message: 'No tienes capital', is_exiled: false });
            }
            if (isExiled) {
                return res.json({ success: true, h3_index: null, is_exiled: true, message: '⛓️ Estás en el exilio. Coloniza cualquier feudo libre para reanudar tu reino.' });
            }
            res.json({ success: true, h3_index: row.capital_h3, is_exiled: false });
        } catch (error) {
            Logger.error(error, { endpoint: '/game/capital', method: 'GET', userId: req.user?.player_id });
            res.status(500).json({ success: false, message: 'Error al obtener información de capital' });
        }
    }

    async ClaimTerritory(req, res) {
        const client = await pool.connect();
        const player_id = req.user.player_id;
        try {
            await client.query('BEGIN');
            const result = await executeClaim(client, player_id, { h3_index: req.body?.h3_index });
            await client.query('COMMIT');

            logGameEvent(`[COLONIZACIÓN] Jugador ${player_id} colonizó ${req.body.h3_index}${result.isCapital ? ` (capital) + ${result.bonusHexes.length} adyacentes` : ''}`);
            cache.invalidatePrefix(`economy:${player_id}`);
            res.json({
                success: true,
                new_gold_balance: result.newGold,
                is_capital: result.isCapital,
                was_exiled: result.wasExiled,
                bonus_hexes: result.bonusHexes,
                message: result.isCapital
                    ? `Capital fundada: tu reino comienza aquí (+${result.bonusHexes.length} territorios adyacentes).`
                    : `Territorio n.º ${result.territoryNumber} colonizado.`
            });
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            if (error instanceof GameActionError) {
                return res.status(statusFor(error)).json({ success: false, message: error.message });
            }
            Logger.error(error, { endpoint: '/game/claim', method: 'POST', userId: player_id, payload: req.body });
            res.status(500).json({ success: false, message: 'Error al colonizar el territorio' });
        } finally {
            client.release();
        }
    }

    /**
     * POST /api/military/conquer — same action as /military/conquer-fief (kept for compatibility).
     */
    async conquestTerritory(req, res) {
        return this.conquerFief(req, res);
    }

    /**
     * Conquista un feudo mediante combate contra su milicia local.
     * POST /api/military/conquer-fief
     * Body: { armyId, h3_index }
     */
    async conquerFief(req, res) {
        const client = await pool.connect();
        const player_id = req.user.player_id;
        try {
            const { armyId, h3_index } = req.body;
            await client.query('BEGIN');
            const r = await executeFiefConquest(client, player_id, { army_id: armyId, h3_index });
            await client.query('COMMIT');

            cache.invalidatePrefix(`economy:${player_id}`);
            logGameEvent(`[CONQUISTA-FEUDO] Jugador ${player_id} atacó ${h3_index}: ${r.result}${r.is_capital_conquest ? ` — ¡CAPITAL! Cascada: ${r.cascaded_fiefs} feudos` : ''}`);

            return res.json({
                success: true,
                ...r,
                message: r.is_capital_conquest
                    ? `Capital conquistada, y con ella ${r.cascaded_fiefs} territorios asociados.`
                    : r.result === 'victory' ? 'Territorio conquistado.'
                    : r.result === 'draw'    ? 'El territorio cambia de manos por desgaste.'
                    : r.army_destroyed       ? 'Tu ejército fue aniquilado por la resistencia.'
                                             : 'Tus tropas se retiran derrotadas.'
            });
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            if (error instanceof GameActionError) {
                return res.status(statusFor(error)).json({ success: false, message: error.message, code: error.code });
            }
            Logger.error(error, { endpoint: '/military/conquer-fief', method: 'POST', userId: player_id, payload: req.body });
            return res.status(500).json({ success: false, message: 'Error al procesar la conquista del feudo' });
        } finally {
            client.release();
        }
    }
    async UpgradeFarm(req, res) {
        const client = await pool.connect();
        const player_id = req.user.player_id;
        try {
            const { h3_index } = req.params;
            await client.query('BEGIN');
            const r = await executeFarmUpgrade(client, player_id, { h3_index });
            await client.query('COMMIT');

            logGameEvent(`[GRANJA] Jugador ${player_id} mejoró granja en ${h3_index} al nivel ${r.new_level}`);
            res.json({ success: true, message: `Granja mejorada al nivel ${r.new_level}`, ...r });
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            if (error instanceof GameActionError) {
                return res.status(statusFor(error)).json({ success: false, message: error.message });
            }
            Logger.error(error, { endpoint: `/fiefs/${req.params.h3_index}/upgrade-farm`, method: 'POST', userId: player_id });
            res.status(500).json({ success: false, message: 'Error al mejorar la granja' });
        } finally {
            client.release();
        }
    }

    /**
     * GET /api/fiefs/farms/upgrade-all?from_level=&to_level=&terrain=
     * Summary for the bulk land-upgrade form: fertile fiefs per terrain group and level.
     * When from_level/to_level are given, also returns the quote for that selection.
     */
    async QuoteUpgradeAllFarms(req, res) {
        const player_id = req.user.player_id;
        try {
            const groups = GAME_CONFIG.TERRAIN_GROUPS;
            const maxLevel = infrastructure.FARM_MAX_LEVEL;
            const summary = await KingdomModel.GetFarmLevelSummary(pool, player_id);

            // levels[groupKey][level] = number of fertile fiefs at that level
            const levels = { all: Array(maxLevel + 1).fill(0) };
            for (const key of Object.keys(groups)) levels[key] = Array(maxLevel + 1).fill(0);
            for (const row of summary) {
                const lvl = Math.min(row.farm_level, maxLevel);
                levels.all[lvl] += row.count;
                for (const [key, g] of Object.entries(groups)) {
                    if (g.ids.includes(row.terrain_type_id)) levels[key][lvl] += row.count;
                }
            }

            const player = await KingdomModel.GetPlayerGold(pool, player_id);
            const gold = Number(player?.gold ?? 0);
            const response = {
                success: true,
                max_level: maxLevel,
                terrains: [
                    { key: 'all', label: 'Todos' },
                    ...Object.entries(groups).map(([key, g]) => ({ key, label: g.label })),
                ],
                levels,
                gold,
                quote: null,
            };

            if (req.query.from_level !== undefined) {
                const filter = infrastructure.parseFarmUpgradeFilter(req.query, groups);
                if (filter.error) return res.status(400).json({ success: false, message: filter.error });
                const candidates = await KingdomModel.GetFarmUpgradeCandidates(pool, player_id, filter.from, filter.terrainIds);
                const plan = infrastructure.planFarmUpgradeRange(candidates, filter.from, filter.to, CONFIG);
                response.quote = {
                    from_level: filter.from,
                    to_level: filter.to,
                    terrain: filter.terrain,
                    count: plan.count,
                    unit_cost: plan.unit_cost,
                    total_cost: plan.total_cost,
                    affordable: plan.count > 0 && gold >= plan.total_cost,
                };
            }
            res.json(response);
        } catch (error) {
            Logger.error(error, { endpoint: '/fiefs/farms/upgrade-all', method: 'GET', userId: player_id, query: req.query });
            res.status(500).json({ success: false, message: 'Error al calcular el coste de mejora de terrenos' });
        }
    }

    /**
     * POST /api/fiefs/farms/upgrade-all
     * Raises every fertile fief at from_level (optionally of a terrain group) to to_level.
     * All or nothing: requires gold for all of them.
     * Body: { from_level, to_level, terrain, expected_cost? } — rejected if the cost changed since the quote.
     */
    async UpgradeAllFarms(req, res) {
        const player_id = req.user.player_id;
        const expected_cost = req.body?.expected_cost;
        const filter = infrastructure.parseFarmUpgradeFilter(req.body, GAME_CONFIG.TERRAIN_GROUPS);
        if (filter.error) return res.status(400).json({ success: false, message: filter.error });

        const client = await pool.connect();
        try {
            await client.query('BEGIN');

            const player = await KingdomModel.GetPlayerGoldForUpdate(client, player_id);
            const candidates = await KingdomModel.GetFarmUpgradeCandidates(
                client, player_id, filter.from, filter.terrainIds, true
            );
            const plan = infrastructure.planFarmUpgradeRange(candidates, filter.from, filter.to, CONFIG);

            if (plan.count === 0) {
                await client.query('ROLLBACK');
                return res.status(400).json({ success: false, message: 'No hay terrenos que cumplan esos criterios' });
            }
            if (expected_cost !== undefined && Number(expected_cost) !== plan.total_cost) {
                await client.query('ROLLBACK');
                return res.status(409).json({
                    success: false,
                    message: `El coste ha cambiado a ${plan.total_cost.toLocaleString('es-ES')} de oro. Revísalo y confirma de nuevo.`,
                    total_cost: plan.total_cost,
                    count: plan.count,
                });
            }
            const gold = Number(player?.gold ?? 0);
            if (gold < plan.total_cost) {
                await client.query('ROLLBACK');
                return res.status(400).json({
                    success: false,
                    message: `Oro insuficiente. Coste: ${plan.total_cost.toLocaleString('es-ES')}, disponible: ${Math.floor(gold).toLocaleString('es-ES')}`,
                });
            }

            await KingdomModel.ApplyFarmUpgradeRange(client, player_id, plan.h3_indices, filter.to, plan.total_cost);
            await client.query('COMMIT');

            logGameEvent(`[GRANJA] Jugador ${player_id} mejoró ${plan.count} terrenos (${filter.terrain}) de nivel ${filter.from} a ${filter.to} por ${plan.total_cost} de oro`);
            Logger.action(`Mejora masiva de terrenos (${filter.terrain}) nivel ${filter.from}→${filter.to}: ${plan.count} feudos, ${plan.total_cost} de oro`, player_id);
            res.json({
                success: true,
                message: `${plan.count} terreno${plan.count !== 1 ? 's' : ''} mejorado${plan.count !== 1 ? 's' : ''} de nivel ${filter.from} a ${filter.to}`,
                upgraded: plan.count,
                gold_spent: plan.total_cost,
                new_gold: gold - plan.total_cost,
            });
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            Logger.error(error, { endpoint: '/fiefs/farms/upgrade-all', method: 'POST', userId: player_id, payload: req.body });
            res.status(500).json({ success: false, message: 'Error al mejorar los terrenos' });
        } finally {
            client.release();
        }
    }

    async InitializePlayer(req, res) {
        const player_id      = req.user.player_id;
        const randomBonus    = req.query?.random_bonus === 'true';
        // The random-character bonus is only for players who let the server pick the culture:
        // with the bonus, a requested culture is ignored (it is assigned by location)
        const requestedCulture = req.query?.culture_id ? parseInt(req.query.culture_id, 10) : null;
        const forceCultureId = randomBonus || !Number.isInteger(requestedCulture) ? null : requestedCulture;
        const linaje         = (req.query?.linaje ?? '').trim().replace(/\p{L}+/gu, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
        const gender         = req.query?.gender === 'F' ? 'F' : 'M';

        // Validate linaje
        if (!linaje || linaje.length < 3 || linaje.length > 30) {
            return res.status(400).json({ success: false, message: 'El nombre del linaje debe tener entre 3 y 30 caracteres.' });
        }
        if (!/^[\p{L}\s\-']+$/u.test(linaje)) {
            return res.status(400).json({ success: false, message: 'El linaje solo puede contener letras, espacios y guiones.' });
        }
        if (isProfane(linaje)) {
            return res.status(400).json({ success: false, message: 'Ese nombre no está permitido.' });
        }

        Logger.action(`[Init] player=${player_id} culture_id=${forceCultureId} random_bonus=${randomBonus} linaje=${linaje} gender=${gender}`, player_id);
        try {
            const result = await initializePlayer(player_id, { forceCultureId, randomBonus, linaje, gender });
            if (result.alreadyInitialized) {
                return res.status(409).json({ success: false, message: 'El jugador ya ha sido inicializado' });
            }
            if (result.linajeTaken) {
                return res.status(409).json({ success: false, linaje_taken: true, message: `El linaje "${linaje}" ya está en uso. Elige otro nombre.` });
            }
            Logger.action(
                `✅ Inicialización completada. Capital: ${result.capitalHex}, territorios: ${result.allHexes.length}, pagus: ${result.senorioName ?? 'ninguno'}`,
                player_id
            );
            logGameEvent(`[INIT] Jugador ${player_id} inicializado. Capital: ${result.capitalHex}`);
            res.json({ success: true, capital_h3: result.capitalHex, bonus_hexes: result.allHexes });
        } catch (error) {
            Logger.error(error, { endpoint: '/game/initialize', method: 'POST', userId: player_id });
            res.status(isPublic(error) ? 409 : 500).json({ success: false, message: publicMessage(error, 'Error al inicializar el jugador') });
        }
    }
}

module.exports = new KingdomService();
