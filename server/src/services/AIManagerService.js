/**
 * AIManagerService.js
 *
 * Gestiona los agentes NPC (reinos no-humanos) con ciclos de decisión
 * orientados por perfil de personalidad.
 *
 * Perfiles disponibles:
 *   - farmer: Expansión pacífica, producción de alimentos, defensa reactiva.
 *
 * Ciclo del Agricultor (por orden de prioridad):
 *   A. Amenaza    → recluta en capital/edificio militar si hay enemigos cerca.
 *   B. Construcción → levanta Market o Church si no hay amenaza y tiene oro.
 *   C. Expansión  → coloniza el mejor hex adyacente libre si tiene suficiente oro.
 */

'use strict';

const pool               = require('../../db.js');
const h3                 = require('h3-js');
const { Logger }         = require('../utils/logger');
const { generateAIName } = require('../utils/npcGenerator');
const KingdomModel       = require('../models/KingdomModel');
const recruitmentNetwork = require('../logic/recruitmentNetwork');
const aiProxy            = require('./AIProxyService');
const RelationService    = require('./RelationService');
const newbieProtection   = require('../logic/newbieProtection');
const { executeRecruitment, executeConstruction, executeBuildingUpgrade, buyWorker, GameActionError } = require('./gameActions');
const {
    executeClaim, executeFiefConquest, executeMoveOrder,
    executeWorkerDestination, executeFarmUpgrade, executeProclaimDivision,
    hasConquestRight, executeMergeArmies,
} = require('./territoryActions');
const { findContiguousFiefs } = require('../logic/contiguitySearch');
const { getArmySupply }       = require('../logic/supplyLine');
const ArmyModel          = require('../models/ArmyModel');
const WorkerModel        = require('../models/WorkerModel');
const { getSpawnCoordinates, getNearbySpawnHex } = require('./BotService');
const { initializePlayer, bfsExpandTerritory } = require('../logic/playerInit');
const DivisionModel      = require('../models/DivisionModel');
const MapService             = require('./MapService');
const infrastructure = require('../logic/infrastructure');
const { CONFIG }     = require('../config.js');

// Free fiefs (outside any division) a bot gathers before building a fortress for a new
// division; the proclamation itself needs the señorío minimum (50) around that fortress.
const PAGUS_FORTRESS_MIN_FREE = 35;

// Spawn spots tried in search of one with room for a full starting realm
const SPAWN_ROOM_TRIES = 8;

// ── Taking foreign land (_botTakeHex) ────────────────────────────────────────
// A target the bot gave up on (no conquest right, or an army too strong on it) is left
// alone this many turns (10 bot cycles) before it is considered again.
const TARGET_SKIP_TURNS = 50;
// An expansionist field army only marches out with at least this many men; below that it
// stays at the capital (its reserve), where recruits and returning armies join it.
const EXP_MIN_DISPATCH = 300;
// The balanced bot only attacks an army when the scouts saw one it outnumbers this many
// times over (against the top of the size band reported).
const BALANCED_ATTACK_ADVANTAGE = 2;
const BALANCED_MIN_DISPATCH = 500;
const EXP_TAKE_OPTS      = { stance: 'bold',     minDispatch: EXP_MIN_DISPATCH };
const BALANCED_TAKE_OPTS = { stance: 'cautious', minDispatch: BALANCED_MIN_DISPATCH };

// ── Constantes del perfil Dummy (no hace nada, solo ocupa territorio) ────────
const DUMMY = {
    COLORS: ['#555555','#666666','#777777','#888888','#999999','#aaaaaa','#bbbbbb','#cccccc'],
};

// ── Constantes del perfil Expansionista ──────────────────────────────────────
const EXPANSIONIST = {
    GOLD_TO_BUILD:       8_000,   // Build military only if well-funded
    GOLD_TO_RECRUIT:     5_000,   // Recruit unconditionally above this
    GOLD_TO_EXPAND:          0,   // No gold threshold — always tries to expand
    GOLD_RESERVE:        3_000,   // Never go below this
    RECRUIT_QUANTITY:    100,     // Larger batches for aggression
    GOLD_TO_BUILD_FORTRESS: 20_000, // Oro mínimo para Fortaleza (ya tiene Cuarteles)
    PAGUS_MIN_TERRITORIES:  5,      // Territorios mínimos para iniciar cadena pagus (o antes si al límite de ejércitos)
    COLORS: ['#C0392B','#1A5276','#1E8449','#7D3C98','#D4AC0D','#117A65','#BA4A00','#2E4057','#6C3483','#0E6655'],
    // Cell scoring weights for _loadCandidateHexes
    // High adjacency weight = aggressively fills gaps; low resource = not picky about terrain
    SCORE_WEIGHTS: { resource: 0.5, adjacency: 4.0 },
    PAGUS_GAP_WEIGHTS: { resource: 0.2, adjacency: 8.0 },
};

// ── Constantes del perfil Equilibrado ────────────────────────────────────────
const BALANCED = {
    GOLD_TO_EXPAND:       20_000,  // More conservative than farmer (15K)
    GOLD_TO_BUILD:        5_000,
    GOLD_TO_RECRUIT:      3_000,
    GOLD_RESERVE:         3_500,
    RECRUIT_QUANTITY:     40,
    GARRISON_RATIO:       0.30,    // Maintain 30% of total population as troops
    FOOD_GOLD_RATIO_MIN:  0.30,    // food_stored / gold: below this → prioritize food terrain
    GOLD_TO_BUILD_FORTRESS: 15_000, // Oro mínimo para Cuartel/Fortaleza (pagus)
    PAGUS_MIN_TERRITORIES:  6,      // Territorios mínimos para activar cierre de huecos
    COLORS: ['#1565C0','#1976D2','#283593','#0D47A1','#0288D1','#01579B','#006064','#00695C'],
    // Cell scoring weights: balanced between resources and contiguity
    SCORE_WEIGHTS: { resource: 0.8, adjacency: 3.0 },
    PAGUS_GAP_WEIGHTS: { resource: 0.3, adjacency: 8.0 },
};

// ── Constantes del perfil Agricultor ─────────────────────────────────────────
const FARMER = {
    GOLD_TO_BUILD:       4_000,   // Gold mínimo para iniciar construcción
    GOLD_TO_EXPAND:      15_000,  // Gold mínimo para colonizar
    GOLD_RESERVE:        2_000,   // Nunca gastar por debajo de este umbral
    THREAT_SCAN_RADIUS:  2,       // Radio H3 por cada feudo para detectar enemigos
    MIN_TROOPS_DEFEND:   50,      // Si hay amenaza y tiene < este valor, recluta
    MIN_TROOPS_EXPAND:   30,      // No expandir sin al menos estas tropas en casa
    RECRUIT_QUANTITY:    50,      // Tropas a reclutar en respuesta a amenaza
    FARM_MAX_LEVEL:      5,        // Nivel máximo de granja
    GOLD_TO_UPGRADE_FARM: 5_000,  // Gold mínimo para iniciar mejora de granja
    GOLD_TO_BUILD_FORTRESS: 18_000, // Oro mínimo para construir Cuartel/Fortaleza (pagus)
    PAGUS_MIN_TERRITORIES:  6,      // Territorios mínimos para activar cierre de huecos
    COLORS: ['#8B7355','#6B8E23','#A0522D','#556B2F','#8FBC8F','#BC8F5F','#9ACD32','#DEB887'],
    // Cell scoring weights: strong resource preference (food focus), moderate gap-fill
    SCORE_WEIGHTS: { resource: 1.0, adjacency: 2.0 },
    // Weights for gap-closing mode (pre-pagus): adjacency dominates over resources
    PAGUS_GAP_WEIGHTS: { resource: 0.3, adjacency: 8.0 },
};

class AIManagerService {

    constructor() {
        // playerId → Map(h3 → turn until which the target is skipped). In memory: a restart
        // only makes bots try their old targets once more.
        this._skippedTargets = new Map();
    }

    _skipTarget(playerId, h3Index, turn) {
        if (!this._skippedTargets.has(playerId)) this._skippedTargets.set(playerId, new Map());
        this._skippedTargets.get(playerId).set(h3Index, turn + TARGET_SKIP_TURNS);
    }

    _isSkipped(playerId, h3Index, turn) {
        const until = this._skippedTargets.get(playerId)?.get(h3Index);
        if (until === undefined) return false;
        if (turn < until) return true;
        this._skippedTargets.get(playerId).delete(h3Index);
        return false;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PÚBLICO: Spawning de agentes
    // ─────────────────────────────────────────────────────────────────────────

    async spawnDummyAgent(callerPlayerId) {
        // Buscar un hex libre a <= 10 celdas de cualquier capital de pagus (political_divisions)
        const { rows: capitals } = await pool.query(
            `SELECT capital_h3 FROM political_divisions WHERE capital_h3 IS NOT NULL`
        );
        if (capitals.length === 0) return { success: false, message: 'No hay capitales de pagus definidas en el mapa' };

        // Barajar para no sesgar siempre hacia el mismo pagus
        const shuffled = capitals.sort(() => Math.random() - 0.5);
        let spawnHex = null;
        for (const { capital_h3 } of shuffled) {
            spawnHex = await getNearbySpawnHex(capital_h3, 10);
            if (spawnHex) break;
        }

        if (!spawnHex) return { success: false, message: 'No hay hexágonos libres a menos de 10 casillas de ninguna capital de pagus' };

        return this._spawnAgent('dummy', DUMMY, spawnHex);
    }

    async spawnFarmerAgent(targetH3 = null) {
        return this._spawnAgent('farmer', FARMER, targetH3);
    }

    async spawnExpansionistAgent(targetH3 = null) {
        return this._spawnAgent('expansionist', EXPANSIONIST, targetH3);
    }

    async spawnBalancedAgent(targetH3 = null) {
        return this._spawnAgent('balanced', BALANCED, targetH3);
    }

    /**
     * Free spot to found a realm on, preferring one with room for a full starting realm
     * (señorío minimum): a spot boxed in by rivers or neighbours leaves the bot unable to
     * ever grow. Tries SPAWN_ROOM_TRIES spots and keeps the roomiest. Read-only.
     * @returns {Promise<{h3_index: string, player_target: any, room: number}|null>}
     */
    async _findRoomySpawn() {
        const rank   = await DivisionModel.GetSenorioRank(pool);
        const needed = rank?.min_fiefs_required ?? 40;
        let best = null;
        for (let i = 0; i < SPAWN_ROOM_TRIES; i++) {
            const coords = await getSpawnCoordinates();
            if (!coords?.h3_index) continue;
            const { bonusHexes } = await bfsExpandTerritory(pool, coords.h3_index, needed);
            const room = bonusHexes.length + 1;
            if (!best || room > best.room) best = { ...coords, room };
            if (room >= needed) break;
        }
        if (best && best.room < needed) {
            Logger.action(`[AI] Spawn sin espacio completo: el mejor sitio tras ${SPAWN_ROOM_TRIES} intentos da ${best.room}/${needed} feudos`);
        }
        return best;
    }

    /**
     * An exiled bot founds its realm again, like an exiled player: colonizing a free hex
     * (free, no adjacency, executeClaim). Next to its biggest army if there is free land
     * there, otherwise on a roomy spawn spot. Returns true when the bot was exiled (its
     * turn ends here either way).
     */
    async _botRefoundIfExiled(agent, turn) {
        const { player_id: playerId, display_name: botName } = agent;
        const st = await pool.query('SELECT is_exiled FROM players WHERE player_id = $1', [playerId]);
        if (!st.rows[0]?.is_exiled) return false;

        let targetH3 = null;
        const armyRes = await pool.query(`
            SELECT a.h3_index FROM armies a
            LEFT JOIN troops t ON t.army_id = a.army_id
            WHERE a.player_id = $1 AND a.h3_index IS NOT NULL
            GROUP BY a.army_id, a.h3_index
            ORDER BY COALESCE(SUM(t.quantity), 0) DESC
            LIMIT 1
        `, [playerId]);
        if (armyRes.rows.length > 0) {
            const near = h3.gridDisk(armyRes.rows[0].h3_index, 3);
            const free = await pool.query(`
                SELECT m.h3_index FROM h3_map m
                LEFT JOIN terrain_types t ON t.terrain_type_id = m.terrain_type_id
                WHERE m.h3_index = ANY($1::text[]) AND m.player_id IS NULL
                  AND COALESCE(t.is_colonizable, TRUE)
            `, [near]);
            if (free.rows.length > 0) {
                const origin = armyRes.rows[0].h3_index;
                free.rows.sort((a, b) => h3.gridDistance(origin, a.h3_index) - h3.gridDistance(origin, b.h3_index));
                targetH3 = free.rows[0].h3_index;
            }
        }
        if (!targetH3) targetH3 = (await this._findRoomySpawn())?.h3_index ?? null;
        if (!targetH3) {
            Logger.bot(playerId, `[TURN ${turn}] ⛓️ En el exilio: no hay tierra libre donde refundar`);
            return true;
        }

        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const r = await this._botTry(client, playerId, turn, 'refundar',
                () => executeClaim(client, playerId, { h3_index: targetH3 }, { actorName: botName }));
            await client.query('COMMIT');
            if (r) Logger.bot(playerId, `[TURN ${turn}] ⛓️ Refunda su reino en ${targetH3} (+${r.bonusHexes.length} adyacentes)`);
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            Logger.error(error, { context: 'AIManagerService._botRefoundIfExiled', playerId, turn });
        } finally {
            client.release();
        }
        return true;
    }

    /**
     * Lógica de spawn compartida.
     * Crea el jugador IA, reclama el hex capital y los vecinos colonizables de radio 1.
     */
    async _spawnAgent(profile, config, targetH3 = null) {
        const LABEL = { farmer: 'Agricultor', expansionist: 'Expansionista', balanced: 'Equilibrado', dummy: 'Dummy' };

        // Spawn location (bots appear near a player); read-only
        let spawnHex     = targetH3;
        let playerTarget = null;
        if (!spawnHex) {
            const best   = await this._findRoomySpawn();
            spawnHex     = best?.h3_index ?? null;
            playerTarget = best?.player_target ?? null;
        }
        if (!spawnHex) {
            return { success: false, message: 'No se encontró un hex disponible para el agente IA' };
        }

        // 1. Player row (not initialized yet). Gold, culture, territory, army, characters
        //    and the starting division all come from initializePlayer — the same code path
        //    a human player goes through.
        const aiColor    = config.COLORS[Math.floor(Math.random() * config.COLORS.length)];
        const aiUsername = `ai_${profile}_${Date.now()}`;
        let aiName       = generateAIName(profile);
        let aiPlayerId   = null;
        try {
            const playerResult = await pool.query(
                `INSERT INTO players (username, password, display_name, color, gold, is_ai, ai_profile, role)
                 VALUES ($1, 'NO_LOGIN', $2, $3, 0, TRUE, $4, 'player')
                 RETURNING player_id`,
                [aiUsername, aiName, aiColor, profile]
            );
            aiPlayerId = playerResult.rows[0].player_id;

            // 2. Same initialization as a human player, on the chosen hex
            const gender = Math.random() < 0.5 ? 'M' : 'F';
            let init = await initializePlayer(aiPlayerId, { linaje: aiName, gender, forceCapitalHex: spawnHex });
            if (init?.linajeTaken) {
                aiName = `${aiName} ${aiPlayerId}`;
                init = await initializePlayer(aiPlayerId, { linaje: aiName, gender, forceCapitalHex: spawnHex });
            }
            if (!init?.success) throw new Error('No se pudo inicializar el agente');

            // 3. Test armies (dummy profile only — a debugging aid, not a game rule)
            if (profile === 'dummy') await this._createDummyArmies(aiPlayerId, aiName, init.allHexes);

            const nearLabel = playerTarget
                ? `cerca de ${playerTarget.display_name} (jugador #${playerTarget.player_id})`
                : 'en posición aleatoria';
            Logger.action(
                `[ACTION][${aiName}]: Agente ${LABEL[profile] ?? profile} fundado en ${init.capitalHex} (${init.allHexes.length} hexes, ${nearLabel})`,
                { player_id: aiPlayerId, h3_index: init.capitalHex }
            );
            Logger.bot(aiPlayerId,
                `========== AGENTE CREADO: ${aiName} (${LABEL[profile] ?? profile}) | Capital: ${init.capitalHex} | Hexes: ${init.allHexes.length} | Spawn: ${nearLabel} ==========`
            );
            return { success: true, player_id: aiPlayerId, name: aiName,
                     h3_index: init.capitalHex, hexes_claimed: init.allHexes.length };
        } catch (error) {
            // Leave no half-created bot behind
            if (aiPlayerId) {
                await pool.query('UPDATE players SET deleted = TRUE WHERE player_id = $1 AND is_initialized = FALSE', [aiPlayerId]).catch(() => {});
            }
            Logger.error(error, { context: `AIManagerService._spawnAgent[${profile}]`, targetH3 });
            return { success: false, message: error.message };
        }
    }

    /** Dummy profile: three small test armies (100 / 10 / 1) on its own fiefs. */
    async _createDummyArmies(playerId, botName, hexes) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const unitResult = await client.query(
                `SELECT ut.unit_type_id FROM unit_types ut
                 JOIN players p ON p.culture_id = ut.culture_id
                 WHERE p.player_id = $1 AND ut.unit_class = 'INFANTRY_1'
                 ORDER BY ut.unit_type_id LIMIT 1`,
                [playerId]
            );
            const basicUnitId = unitResult.rows[0]?.unit_type_id;
            const armyHexes = (hexes || []).slice(1, 4);
            if (basicUnitId) {
                const sizes = [100, 10, 1].slice(0, armyHexes.length);
                for (let i = 0; i < sizes.length; i++) {
                    const army = await ArmyModel.CreateArmy(client, String(sizes[i]), playerId, armyHexes[i], false);
                    await ArmyModel.AddTroops(client, army.rows[0].army_id, basicUnitId, sizes[i]);
                }
                Logger.action(`[ACTION][${botName}]: Ejércitos dummy creados (${sizes.join('/')})`);
            }
            await client.query('COMMIT');
        } catch (err) {
            await client.query('ROLLBACK').catch(() => {});
            Logger.error(err, { context: 'AIManagerService._createDummyArmies', playerId });
        } finally {
            client.release();
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PÚBLICO: Procesar un turno para todos los agentes activos
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Llamado por el motor de turnos cada N turnos.
     * Itera todos los agentes IA y ejecuta su ciclo de decisión.
     * @param {number} turn - Número de turno actual
     */
    async processAITurn(turn) {
        let agents = [];
        const qClient = await pool.connect();
        try {
            const result = await qClient.query(
                `SELECT player_id, display_name, ai_profile FROM players WHERE is_ai = TRUE AND deleted = FALSE`
            );
            agents = result.rows;
        } finally {
            qClient.release();
        }

        if (agents.length === 0) return;
        Logger.engine(`[TURN ${turn}] 🤖 AI: procesando ${agents.length} agente(s)...`);

        // Check proxy availability once per cycle (cached 30s) — avoids per-agent DB hits
        const availability = await aiProxy.checkAvailability();
        const { available: aiAvailable, provider: aiProvider } = availability;
        Logger.engine(`[TURN ${turn}] 🤖 AI proxy: available=${aiAvailable}, provider=${aiProvider}${availability.reason ? `, reason=${availability.reason}` : ''}${availability.totalTokens != null ? `, tokens=${availability.totalTokens}/${availability.maxBudget}` : ''}`);

        for (const agent of agents) {
            try {
                // Diplomacy first: answer peace proposals (same accept/reject path as players)
                await RelationService.answerPeaceProposals(agent.player_id, turn);

                // In exile: found the realm again (same claim as a player); nothing else this turn
                if (await this._botRefoundIfExiled(agent, turn)) continue;

                if (aiAvailable) {
                    await this._processAIGuidedTurn(agent, turn);
                } else {
                    // Procedural fallback (default behavior)
                    if (agent.ai_profile === 'farmer') {
                        await this._processFarmerTurn(agent, turn);
                    } else if (agent.ai_profile === 'expansionist') {
                        await this._processExpansionistTurn(agent, turn);
                    } else if (agent.ai_profile === 'balanced') {
                        await this._processBalancedTurn(agent, turn);
                    }
                }
            } catch (agentError) {
                Logger.error(agentError, {
                    context: 'AIManagerService.processAITurn',
                    turn, playerId: agent.player_id, provider: aiProvider,
                });
            }
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Ciclo completo del Agricultor
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Ciclo de decisión del perfil Agricultor.
     * Prioridad: A (amenaza) → B (granjas) → C (mercado) → D (fortaleza) → E (expansión) → F (pagus)
     */
    async _processFarmerTurn(agent, turn) {
        const { player_id: playerId, display_name: botName } = agent;
        // ── Paso A: Análisis + detección de amenaza ──────────────────────────
        const state = await this._farmerAnalysis(playerId);
        if (!state || state.territories.length === 0) return; // IA sin territorios

        if (state.isThreatened) {
            // En modo defensivo: solo recluta, omite el resto
            if (state.totalTroops < FARMER.MIN_TROOPS_DEFEND) {
                await this._farmerThreatResponse(state, playerId, botName, turn);
            } else {
                Logger.bot(playerId, `[TURN ${turn}] 🛡️ Amenazado pero con tropas suficientes (${state.totalTroops})`);
            }
            return;
        }

        // ── Paso B: Mejora de granjas (prioridad productiva) ─────────────────
        const clientB = await pool.connect();
        try {
            await clientB.query('BEGIN');
            await this._farmerUpgradeFarms(clientB, playerId, botName, state, turn);
            await clientB.query('COMMIT');
        } catch (error) {
            await clientB.query('ROLLBACK').catch(() => {});
            Logger.error(error, { context: 'AIManagerService._processFarmerTurn.B', playerId, turn });
        } finally {
            clientB.release();
        }

        // ── Paso C: Construir Mercado (uno por pagus) ─────────────────────────
        const clientC = await pool.connect();
        try {
            await clientC.query('BEGIN');
            await this._farmerConstruction(clientC, playerId, botName, state, turn);
            await clientC.query('COMMIT');
        } catch (error) {
            await clientC.query('ROLLBACK').catch(() => {});
            Logger.error(error, { context: 'AIManagerService._processFarmerTurn.C', playerId, turn });
        } finally {
            clientC.release();
        }

        // ── Paso D: Fortaleza en capital (solo cuando tiene suficientes territorios) ──
        if (state.hasPagus || state.territories.length >= FARMER.PAGUS_MIN_TERRITORIES) {
            const clientD = await pool.connect();
            try {
                await clientD.query('BEGIN');
                if (state.hasPagus) await this._botBuildPagusFortress(clientD, playerId, botName, FARMER.GOLD_TO_BUILD_FORTRESS, turn);
                else await this._botBuildFortaleza(clientD, playerId, botName, state, FARMER.GOLD_TO_BUILD_FORTRESS, turn);
                await clientD.query('COMMIT');
            } catch (error) {
                await clientD.query('ROLLBACK').catch(() => {});
                Logger.error(error, { context: 'AIManagerService._processFarmerTurn.D', playerId, turn });
            } finally {
                clientD.release();
            }
        }

        // ── Paso E: Expansión (conservadora, solo hexes libres) ───────────────
        const clientE = await pool.connect();
        try {
            await clientE.query('BEGIN');
            await this._farmerExpansion(clientE, playerId, botName, state, turn);
            await clientE.query('COMMIT');
        } catch (error) {
            await clientE.query('ROLLBACK').catch(() => {});
            Logger.error(error, { context: 'AIManagerService._processFarmerTurn.E', playerId, turn });
        } finally {
            clientE.release();
        }

        // ── Paso F: Fundar pagus (si hay Fortaleza + suficientes feudos contiguos) ──
        await this._botFoundPagus(playerId, botName, turn);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Fases de análisis
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Fase A — Lee el estado completo del agente y detecta amenazas.
     * Sin transacción (solo lectura).
     * @returns {Object|null} state
     */
    async _farmerAnalysis(playerId) {
        const client = await pool.connect();
        try {
            // Foto del reino: territorios, gold, edificios, tropas propias
            const kingdomResult = await client.query(`
                SELECT
                    m.h3_index,
                    td.population,
                    td.food_stored,
                    td.farm_level,
                    tt.food_output,
                    tt.name               AS terrain_name,
                    p.gold,
                    p.capital_h3,
                    fb.building_id        AS existing_building_id,
                    fb.is_under_construction,
                    bt.name               AS building_type_name
                FROM territory_details td
                JOIN h3_map m          ON td.h3_index = m.h3_index
                JOIN terrain_types tt  ON m.terrain_type_id = tt.terrain_type_id
                JOIN players p         ON p.player_id = m.player_id
                LEFT JOIN fief_buildings fb  ON fb.h3_index = td.h3_index
                LEFT JOIN buildings bld      ON bld.id = fb.building_id
                LEFT JOIN building_types bt  ON bt.building_type_id = bld.type_id
                WHERE m.player_id = $1
            `, [playerId]);

            if (kingdomResult.rows.length === 0) return null;

            const gold       = parseInt(kingdomResult.rows[0].gold) || 0;
            const capitalH3  = kingdomResult.rows[0].capital_h3;
            const territories = kingdomResult.rows;

            // Troop count
            const troopResult = await client.query(`
                SELECT COALESCE(SUM(tr.quantity), 0)::int AS total
                FROM armies a
                JOIN troops tr ON tr.army_id = a.army_id
                WHERE a.player_id = $1
            `, [playerId]);
            const totalTroops = parseInt(troopResult.rows[0].total) || 0;

            // Feudos sin edificio (candidatos para construir)
            const territoriesWithoutBuilding = territories.filter(t => !t.existing_building_id);

            // Localizaciones válidas para reclutar: capital + feudos con edificio militar completado
            const recruitLocations = [];
            if (capitalH3) recruitLocations.push(capitalH3);
            for (const t of territories) {
                if (t.h3_index !== capitalH3 &&
                    t.building_type_name === 'military' &&
                    t.existing_building_id &&
                    !t.is_under_construction) {
                    recruitLocations.push(t.h3_index);
                }
            }

            // Detección de amenaza: escanear radio THREAT_SCAN_RADIUS alrededor de TODOS los feudos
            const scanAreaSet = new Set();
            for (const t of territories) {
                h3.gridDisk(t.h3_index, FARMER.THREAT_SCAN_RADIUS).forEach(cell => scanAreaSet.add(cell));
            }
            const scanArea = [...scanAreaSet];

            const threatResult = await client.query(`
                SELECT COUNT(*)::int AS enemy_count
                FROM armies
                WHERE h3_index = ANY($1) AND player_id != $2
            `, [scanArea, playerId]);
            const isThreatened = parseInt(threatResult.rows[0].enemy_count) > 0;

            // Expansion candidates: adjacent non-owned hexes
            const ownedSet    = new Set(territories.map(t => t.h3_index));
            const candidateSet = new Set();
            for (const hex of ownedSet) {
                h3.gridDisk(hex, 1)
                  .filter(n => n !== hex && !ownedSet.has(n))
                  .forEach(n => candidateSet.add(n));
            }

            // Feudos con producción de comida y granja por debajo del máximo (candidatos a mejora)
            const farmUpgradeCandidates = territories.filter(t =>
                parseInt(t.food_output) > 0 && parseInt(t.farm_level || 0) < FARMER.FARM_MAX_LEVEL
            );

            // Owns a division of its own (a conquered fief may still sit in someone else's)
            const hasPagus = (await client.query(
                'SELECT 1 FROM political_divisions WHERE player_id = $1 LIMIT 1', [playerId]
            )).rows.length > 0;

            return {
                gold, capitalH3, territories, ownedSet, territoriesWithoutBuilding,
                totalTroops, recruitLocations, isThreatened,
                candidateSet: [...candidateSet],
                farmUpgradeCandidates,
                hasPagus,
            };
        } finally {
            client.release();
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Fase B — Construcción de infraestructura
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Fase C — Construcción: levanta un Mercado en el pagus del jugador que aún no tenga uno.
     * Regla: máximo 1 Mercado por pagus (activo o en construcción).
     * Objetivo: el feudo sin edificio con mayor food_stored dentro de ese pagus.
     */
    async _farmerConstruction(client, playerId, botName, state, turn) {
        if (state.gold < FARMER.GOLD_TO_BUILD) return;
        if (state.territoriesWithoutBuilding.length === 0) return;

        // Obtener el edificio económico base de la cultura del bot (equivalente al Mercado)
        const marketResult = await client.query(`
            SELECT b.id, b.gold_cost
            FROM buildings b
            JOIN building_types bt ON bt.building_type_id = b.type_id
            WHERE bt.name = 'economic'
              AND b.required_building_id IS NULL
              AND (b.culture_id IS NULL OR b.culture_id = (SELECT culture_id FROM players WHERE player_id = $1))
            ORDER BY b.gold_cost ASC
            LIMIT 1
        `, [playerId]);
        if (marketResult.rows.length === 0) return;

        const market = marketResult.rows[0];
        if (state.gold - parseInt(market.gold_cost) < FARMER.GOLD_RESERVE) return;

        // Pagus propios que ya tienen un Mercado (activo o en construcción)
        const pagusWithMarketResult = await client.query(`
            SELECT DISTINCT td.division_id
            FROM territory_details td
            JOIN fief_buildings fb ON fb.h3_index = td.h3_index
            JOIN buildings b ON b.id = fb.building_id
            JOIN building_types bt ON bt.building_type_id = b.type_id
            JOIN h3_map m ON m.h3_index = td.h3_index
            WHERE bt.name = 'economic'
              AND td.division_id IS NOT NULL
              AND m.player_id = $1
        `, [playerId]);
        const pagusWithMarket = new Set(pagusWithMarketResult.rows.map(r => r.division_id));

        // Candidatos: sin edificio, en un pagus propio que aún no tiene Mercado
        const candidates = state.territoriesWithoutBuilding.filter(t =>
            t.division_id != null && !pagusWithMarket.has(t.division_id)
        );
        if (candidates.length === 0) return;

        // Construir en el feudo candidato con mayor food_stored
        const target = candidates.reduce((best, t) =>
            parseInt(t.food_stored) > parseInt(best.food_stored) ? t : best
        );

        try {
            if (!(await this._botBuild(client, playerId, botName, target.h3_index, market.id, turn))) return;
            Logger.bot(playerId, `[TURN ${turn}] 🏪 Inició construcción de Mercado en ${target.h3_index} (pagus ${target.division_id})`);
        } catch (err) {
            if (err instanceof GameActionError) {
                Logger.bot(playerId, `[TURN ${turn}] ⚠️ Construcción de Mercado rechazada: ${err.message}`);
            } else { throw err; }
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Fase D — Mejora de granjas
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Fase D — Mejora de granjas: sube el nivel de la granja en el feudo con mayor
     * food_output entre los candidatos (terreno fértil y nivel < FARM_MAX_LEVEL).
     * Solo una mejora por turno para simular toma de decisión gradual.
     */
    async _farmerUpgradeFarms(client, playerId, botName, state, turn) {
        if (state.gold < FARMER.GOLD_TO_UPGRADE_FARM) return;
        if (state.farmUpgradeCandidates.length === 0) return;

        // Objetivo: feudo con mayor food_output base (más rentable mejorar)
        const target = state.farmUpgradeCandidates.reduce((best, t) =>
            parseInt(t.food_output) > parseInt(best.food_output) ? t : best
        );

        const currentLevel = parseInt(target.farm_level || 0);
        const cost = infrastructure.calculateFarmUpgradeCost(currentLevel, CONFIG);

        if (state.gold - cost < FARMER.GOLD_RESERVE) return;

        const r = await this._botTry(client, playerId, turn, 'granja',
            () => executeFarmUpgrade(client, playerId, { h3_index: target.h3_index }, { actorName: botName }));
        if (r) Logger.bot(playerId, `[TURN ${turn}] Granja mejorada al nivel ${r.new_level} en ${target.h3_index} (coste: ${r.gold_spent} oro)`);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Fase A — Respuesta a amenaza con reclutamiento
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Respuesta a amenaza: recluta tropas básicas en la primera ubicación válida
     * (capital o feudo con edificio militar) que tenga población suficiente en
     * su red de suministro.
     *
     * Cumple la Regla de Red de Suministro: usa recruitmentNetwork para
     * verificar y detraer población de los feudos conectados.
     *
     * @param {Object} state     - Estado pre-calculado por _farmerAnalysis
     * @param {number} playerId
     * @param {number} turn
     */
    async _farmerThreatResponse(state, playerId, botName, turn) {
        if (state.recruitLocations.length === 0) return;

        // Obtener tipo de unidad más barata (Milicia)
        const unitResult = await pool.query(`
            SELECT ut.unit_type_id, COALESCE(r.amount, 0)::int AS gold_cost
            FROM unit_types ut
            LEFT JOIN unit_requirements r
              ON r.unit_type_id = ut.unit_type_id AND r.resource_type = 'gold'
            ORDER BY COALESCE(r.amount, 0) ASC
            LIMIT 1
        `);
        if (unitResult.rows.length === 0) return;

        const unitType      = unitResult.rows[0];
        const totalGoldCost = unitType.gold_cost * FARMER.RECRUIT_QUANTITY;

        // Verificación rápida de gold antes de abrir transacción
        if (state.gold < totalGoldCost + FARMER.GOLD_RESERVE) return;

        const client = await pool.connect();
        try {
            await client.query('BEGIN');

            // Re-verificar gold con bloqueo para evitar condiciones de carrera
            const freshGoldResult = await client.query(
                'SELECT gold FROM players WHERE player_id = $1 FOR NO KEY UPDATE',
                [playerId]
            );
            const currentGold = parseInt(freshGoldResult.rows[0]?.gold) || 0;
            if (currentGold < totalGoldCost + FARMER.GOLD_RESERVE) {
                await client.query('ROLLBACK');
                return;
            }

            // Buscar primera ubicación válida con población suficiente en red conectada
            let recruitH3 = null;
            for (const locationH3 of state.recruitLocations) {
                const network      = await recruitmentNetwork.getConnectedNetwork(client, locationH3, playerId);
                const fiefPops     = await recruitmentNetwork.getFiefPopulations(client, network);
                const availablePop = recruitmentNetwork.calcRecruitablePool(fiefPops, await recruitmentNetwork.getCurrentTurn(client));
                if (availablePop >= FARMER.RECRUIT_QUANTITY) {
                    recruitH3 = locationH3;
                    break;
                }
            }

            if (!recruitH3) {
                await client.query('ROLLBACK');
                Logger.bot(playerId, `[TURN ${turn}] 🛡️ Amenazado pero sin población suficiente para reclutar`);
                return;
            }

            // executeRecruitment aplica todas las validaciones + muta DB
            await executeRecruitment(
                client, playerId,
                { h3_index: recruitH3, unit_type_id: unitType.unit_type_id, quantity: FARMER.RECRUIT_QUANTITY, army_name: 'Milicia Campesina' },
                { actorName: botName }
            );

            await client.query('COMMIT');

            const isCapital = recruitH3 === state.capitalH3;
            Logger.bot(playerId,
                `[TURN ${turn}] ⚔️ Reclutó ${FARMER.RECRUIT_QUANTITY} tropas en ${recruitH3} ` +
                `(${isCapital ? 'capital' : 'cuartel'}, amenaza detectada)`
            );
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            Logger.error(error, { context: 'AIManagerService._farmerThreatResponse', playerId, turn });
        } finally {
            client.release();
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Ciclo completo del Expansionista
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Ciclo de decisión del perfil Expansionista.
     * Prioridad: A0 (incursión capital pagus) → A (expansión) → B (recluta) → C (cuarteles/fortaleza) → D (pagus)
     * No espera amenazas: siempre recluta si hay oro y población suficiente.
     */
    async _processExpansionistTurn(agent, turn) {
        const { player_id: playerId, display_name: botName } = agent;
        const state = await this._expansionistAnalysis(playerId);
        if (!state || state.territories.length === 0) return;

        const client = await pool.connect();
        try {
            await client.query('BEGIN');

            // A0: Incursión a capital de pagus enemiga (máxima prioridad)
            const raidDone = await this._expansionistCapitalRaid(client, playerId, botName, state, turn);

            // A: Expansión normal (solo si no hubo incursión este turno)
            if (!raidDone) {
                await this._expansionistExpansion(client, playerId, botName, state, turn);
            }

            await this._botMergeAtCapital(client, playerId, botName, state.capitalH3, turn); // B0: rejoin the reserve
            await this._expansionistRecruitment(client, playerId, botName, state, turn); // B: Recruit
            await this._expansionistConstruction(client, playerId, botName, state, turn); // C: Build (cuarteles)
            // C+: Fortaleza en capital — cuando tiene suficientes territorios O está al límite de ejércitos
            if (!state.hasPagus && (state.territories.length >= EXPANSIONIST.PAGUS_MIN_TERRITORIES || state.atArmyLimit)) {
                await this._botBuildFortaleza(client, playerId, botName, state, EXPANSIONIST.GOLD_TO_BUILD_FORTRESS, turn);
            } else if (state.hasPagus) {
                await this._botBuildPagusFortress(client, playerId, botName, EXPANSIONIST.GOLD_TO_BUILD_FORTRESS, turn);
            }
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            Logger.error(error, { context: 'AIManagerService._processExpansionistTurn', playerId, turn });
        } finally {
            client.release();
        }

        // D: Fundar pagus (fuera de transacción principal)
        await this._botFoundPagus(playerId, botName, turn);
    }

    /**
     * Fase de análisis del Expansionista (solo lectura).
     * Calcula territorios, frontera, candidatos de expansión y ubicaciones de reclutamiento.
     */
    async _expansionistAnalysis(playerId) {
        const client = await pool.connect();
        try {
            const kingdomResult = await client.query(`
                SELECT
                    m.h3_index,
                    td.population,
                    td.division_id,
                    p.gold,
                    p.capital_h3,
                    fb.building_id        AS existing_building_id,
                    fb.is_under_construction,
                    bt.name               AS building_type_name
                FROM territory_details td
                JOIN h3_map m         ON td.h3_index = m.h3_index
                JOIN players p        ON p.player_id = m.player_id
                LEFT JOIN fief_buildings fb ON fb.h3_index = td.h3_index
                LEFT JOIN buildings bld     ON bld.id = fb.building_id
                LEFT JOIN building_types bt ON bt.building_type_id = bld.type_id
                WHERE m.player_id = $1
            `, [playerId]);

            if (kingdomResult.rows.length === 0) return null;

            const gold      = parseInt(kingdomResult.rows[0].gold) || 0;
            const capitalH3 = kingdomResult.rows[0].capital_h3;
            const territories = kingdomResult.rows;
            const ownedSet  = new Set(territories.map(t => t.h3_index));

            // Expansion candidates: adjacent unclaimed hexes
            const candidateSet = new Set();
            for (const hex of ownedSet) {
                h3.gridDisk(hex, 1)
                  .filter(n => n !== hex && !ownedSet.has(n))
                  .forEach(n => candidateSet.add(n));
            }

            // Frontier hexes: own hexes with at least one non-owned neighbor
            const frontierHexes = territories.filter(t =>
                h3.gridDisk(t.h3_index, 1).some(n => n !== t.h3_index && !ownedSet.has(n))
            );

            // Territories without buildings (frontier priority for construction)
            const territoriesWithoutBuilding = territories.filter(t => !t.existing_building_id);

            // Recruit locations: capital + completed military building fiefs
            const recruitLocations = [];
            if (capitalH3) recruitLocations.push(capitalH3);
            for (const t of territories) {
                if (t.h3_index !== capitalH3 &&
                    t.building_type_name === 'military' &&
                    t.existing_building_id &&
                    !t.is_under_construction) {
                    recruitLocations.push(t.h3_index);
                }
            }

            // Owns a division of its own (a conquered fief may still sit in someone else's)
            const hasPagus = (await client.query(
                'SELECT 1 FROM political_divisions WHERE player_id = $1 LIMIT 1', [playerId]
            )).rows.length > 0;

            // Capacidad de ejércitos (para activar modo pagus cuando está al límite)
            const capacityResult = await client.query(`
                SELECT
                    (SELECT COUNT(*) FROM armies WHERE player_id = $1 AND NOT is_garrison AND NOT is_naval)::int AS army_count,
                    COALESCE(nr.army_limit, 3) AS army_limit
                FROM players p
                LEFT JOIN noble_ranks nr ON nr.id = p.noble_rank_id
                WHERE p.player_id = $1
            `, [playerId]);
            const fieldArmyCount = capacityResult.rows[0]?.army_count ?? 0;
            const armyLimit      = parseInt(capacityResult.rows[0]?.army_limit) || 3;
            const atArmyLimit    = fieldArmyCount >= armyLimit;

            // Capitales de pagus enemigas, con distancia mínima al territorio del bot
            // y estimación de la población de la capital (proxy de la dificultad de conquista)
            const enemyCapitalsResult = await client.query(`
                SELECT pd.capital_h3, m.player_id AS owner_id,
                       COALESCE(td.population, 200) AS population,
                       COALESCE(td.defense_level, 0) AS defense_level
                FROM political_divisions pd
                JOIN h3_map m ON m.h3_index = pd.capital_h3
                LEFT JOIN territory_details td ON td.h3_index = pd.capital_h3
                WHERE pd.player_id != $1 AND pd.capital_h3 IS NOT NULL
            `, [playerId]);

            // Para cada capital enemiga, calcular la distancia H3 mínima desde cualquier feudo propio
            const enemyCapitals = enemyCapitalsResult.rows.map(cap => {
                let minDist = Infinity;
                for (const hex of ownedSet) {
                    try {
                        const d = h3.gridDistance(hex, cap.capital_h3);
                        if (d < minDist) minDist = d;
                    } catch { /* resoluciones distintas — ignorar */ }
                }
                return { ...cap, distance: minDist };
            }).filter(c => c.distance < Infinity);

            return {
                gold, capitalH3, territories, ownedSet,
                candidateSet: [...candidateSet],
                frontierHexes, territoriesWithoutBuilding,
                recruitLocations,
                hasPagus,
                enemyCapitals,
                fieldArmyCount, armyLimit, atArmyLimit,
            };
        } finally {
            client.release();
        }
    }

    /**
     * Fase B — Reclutamiento incondicional: recluta si el oro supera el umbral,
     * sin necesidad de amenaza previa.
     * Usa la red de suministro con bloqueo FOR UPDATE.
     */
    async _expansionistRecruitment(client, playerId, botName, state, turn) {
        if (state.recruitLocations.length === 0) return;

        const unitResult = await pool.query(`
            SELECT ut.unit_type_id, COALESCE(r.amount, 0)::int AS gold_cost
            FROM unit_types ut
            LEFT JOIN unit_requirements r
              ON r.unit_type_id = ut.unit_type_id AND r.resource_type = 'gold'
            ORDER BY COALESCE(r.amount, 0) ASC
            LIMIT 1
        `);
        if (unitResult.rows.length === 0) return;

        const unitType    = unitResult.rows[0];
        const totalGoldCost = unitType.gold_cost * EXPANSIONIST.RECRUIT_QUANTITY;

        // Re-verify gold with lock
        const freshGold   = await client.query(
            'SELECT gold FROM players WHERE player_id = $1 FOR NO KEY UPDATE', [playerId]
        );
        const currentGold = parseInt(freshGold.rows[0]?.gold) || 0;
        if (currentGold < EXPANSIONIST.GOLD_TO_RECRUIT) return;
        if (currentGold < totalGoldCost + EXPANSIONIST.GOLD_RESERVE) return;

        // Find first recruit location with sufficient population
        let recruitH3 = null;
        for (const locationH3 of state.recruitLocations) {
            const network      = await recruitmentNetwork.getConnectedNetwork(client, locationH3, playerId);
            const fiefPops     = await recruitmentNetwork.getFiefPopulations(client, network);
            const availablePop = recruitmentNetwork.calcRecruitablePool(fiefPops, await recruitmentNetwork.getCurrentTurn(client));
            if (availablePop >= EXPANSIONIST.RECRUIT_QUANTITY) {
                recruitH3 = locationH3;
                break;
            }
        }

        if (!recruitH3) {
            Logger.bot(playerId, `[TURN ${turn}] ⚔️ Sin población suficiente para reclutar`);
            return;
        }

        // Recruits join the field army already standing there (the reserve), like a player
        // recruiting into an existing army; only with none is a new one raised (army limit)
        const homeArmy = await client.query(`
            SELECT a.name FROM armies a LEFT JOIN troops t ON t.army_id = a.army_id
            WHERE a.player_id = $1 AND a.h3_index = $2 AND a.is_garrison = FALSE
              AND COALESCE(a.is_naval, FALSE) = FALSE AND a.destination IS NULL
            GROUP BY a.army_id, a.name ORDER BY COALESCE(SUM(t.quantity), 0) DESC LIMIT 1
        `, [playerId, recruitH3]);
        const armyName = homeArmy.rows[0]?.name ?? 'Horda Expansionista';

        // _botTry: a refused recruitment (army limit…) must not roll back the whole bot turn
        const recruited = await this._botTry(client, playerId, turn, 'reclutar', () => executeRecruitment(
            client, playerId,
            { h3_index: recruitH3, unit_type_id: unitType.unit_type_id, quantity: EXPANSIONIST.RECRUIT_QUANTITY, army_name: armyName },
            { actorName: botName }
        ));
        if (!recruited) return;

        Logger.bot(playerId, `[TURN ${turn}] ⚔️ Reclutó ${EXPANSIONIST.RECRUIT_QUANTITY} tropas en ${recruitH3}`);
    }

    /**
     * Fase C — Construcción: levanta un cuartel (edificio militar base) en el feudo
     * de frontera más alejado de la capital — empuja el punto de reclutamiento al frente.
     */
    async _expansionistConstruction(client, playerId, botName, state, turn) {
        const freshGold = await client.query(
            'SELECT gold FROM players WHERE player_id = $1', [playerId]
        );
        const currentGold = parseInt(freshGold.rows[0]?.gold) || 0;

        if (currentGold < EXPANSIONIST.GOLD_TO_BUILD) return;

        // Frontier fiefs without any building
        const frontierNoBuild = state.frontierHexes.filter(t => !t.existing_building_id);
        if (frontierNoBuild.length === 0) return;

        // Get base military building for the bot's culture
        const bldResult = await client.query(`
            SELECT b.id, b.name, b.gold_cost, b.construction_time_turns
            FROM buildings b
            JOIN building_types bt ON bt.building_type_id = b.type_id
            WHERE bt.name = 'military'
              AND b.required_building_id IS NULL
              AND (b.culture_id IS NULL OR b.culture_id = (SELECT culture_id FROM players WHERE player_id = $1))
            ORDER BY b.gold_cost ASC
            LIMIT 1
        `, [playerId]);
        if (bldResult.rows.length === 0) return;

        const building = bldResult.rows[0];
        if (currentGold - parseInt(building.gold_cost) < EXPANSIONIST.GOLD_RESERVE) return;

        // Pick the frontier fief FURTHEST from capital (the "front line")
        let target = frontierNoBuild[0];
        if (state.capitalH3 && frontierNoBuild.length > 1) {
            try {
                target = frontierNoBuild.reduce((best, t) => {
                    const dT = h3.gridDistance(state.capitalH3, t.h3_index);
                    const dB = h3.gridDistance(state.capitalH3, best.h3_index);
                    return dT > dB ? t : best;
                });
            } catch { /* gridDistance may throw on mismatched resolutions */ }
        }

        try {
            if (!(await this._botBuild(client, playerId, botName, target.h3_index, building.id, turn))) return;
            Logger.bot(playerId, `[TURN ${turn}] 🏯 Construyendo "${building.name}" en ${target.h3_index} (frontera)`);
        } catch (err) {
            if (err instanceof GameActionError) {
                Logger.bot(playerId, `[TURN ${turn}] ⚠️ Construcción rechazada: ${err.message}`);
            } else { throw err; }
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Ciclo completo del Equilibrado
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Ciclo de decisión del perfil Equilibrado.
     * Prioridad: A (construcción) → B (expansión) → C (fortaleza) → D (reclutamiento) → E (pagus)
     * Evaluación del ratio food/gold para determinar prioridades de expansión.
     */
    async _processBalancedTurn(agent, turn) {
        const { player_id: playerId, display_name: botName } = agent;
        const state = await this._balancedAnalysis(playerId);
        if (!state || state.territories.length === 0) return;

        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await this._balancedConstruction(client, playerId, botName, state, turn); // A: Build
            await this._balancedExpansion(client, playerId, botName, state, turn);    // B: Expand
            // C: Fortaleza en capital cuando tiene suficientes territorios
            if (!state.hasPagus && state.territories.length >= BALANCED.PAGUS_MIN_TERRITORIES) {
                await this._botBuildFortaleza(client, playerId, botName, state, BALANCED.GOLD_TO_BUILD_FORTRESS, turn);
            } else if (state.hasPagus) {
                await this._botBuildPagusFortress(client, playerId, botName, BALANCED.GOLD_TO_BUILD_FORTRESS, turn);
            }
            await this._botMergeAtCapital(client, playerId, botName, state.capitalH3, turn); // D0: rejoin the guard
            await this._balancedRecruitment(client, playerId, botName, state, turn);  // D: Recruit
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            Logger.error(error, { context: 'AIManagerService._processBalancedTurn', playerId, turn });
        } finally {
            client.release();
        }

        // E: Fundar pagus (fuera de transacción principal)
        await this._botFoundPagus(playerId, botName, turn);
    }

    /**
     * Fase de análisis del Equilibrado (solo lectura).
     * Calcula ratio food/gold, objetivo de guarnición y estado general del reino.
     */
    async _balancedAnalysis(playerId) {
        const client = await pool.connect();
        try {
            const kingdomResult = await client.query(`
                SELECT
                    m.h3_index,
                    td.population,
                    td.food_stored,
                    td.division_id,
                    tt.food_output,
                    tt.wood_output,
                    tt.stone_output,
                    tt.name               AS terrain_name,
                    p.gold,
                    p.capital_h3,
                    fb.building_id        AS existing_building_id,
                    fb.is_under_construction,
                    bt.name               AS building_type_name
                FROM territory_details td
                JOIN h3_map m         ON td.h3_index = m.h3_index
                JOIN terrain_types tt ON m.terrain_type_id = tt.terrain_type_id
                JOIN players p        ON p.player_id = m.player_id
                LEFT JOIN fief_buildings fb ON fb.h3_index = td.h3_index
                LEFT JOIN buildings bld     ON bld.id = fb.building_id
                LEFT JOIN building_types bt ON bt.building_type_id = bld.type_id
                WHERE m.player_id = $1
            `, [playerId]);

            if (kingdomResult.rows.length === 0) return null;

            const gold      = parseInt(kingdomResult.rows[0].gold) || 0;
            const capitalH3 = kingdomResult.rows[0].capital_h3;
            const territories = kingdomResult.rows;
            const ownedSet  = new Set(territories.map(t => t.h3_index));

            // Food ratio: compare total food_stored vs current gold
            const totalFoodStored = territories.reduce((s, t) => s + (parseInt(t.food_stored) || 0), 0);
            const foodGoldRatio   = gold > 0 ? totalFoodStored / gold : 1;

            // Garrison target: 30% of total population
            const totalPopulation = territories.reduce((s, t) => s + (parseInt(t.population) || 0), 0);
            const garrisonTarget  = Math.floor(totalPopulation * BALANCED.GARRISON_RATIO);

            const troopResult = await client.query(`
                SELECT COALESCE(SUM(tr.quantity), 0)::int AS total
                FROM armies a
                JOIN troops tr ON tr.army_id = a.army_id
                WHERE a.player_id = $1
            `, [playerId]);
            const totalTroops = parseInt(troopResult.rows[0].total) || 0;

            // Expansion candidates
            const candidateSet = new Set();
            for (const hex of ownedSet) {
                h3.gridDisk(hex, 1)
                  .filter(n => n !== hex && !ownedSet.has(n))
                  .forEach(n => candidateSet.add(n));
            }

            // Frontier hexes (own hexes with at least one non-owned neighbor)
            const frontierSet = new Set(
                territories
                    .filter(t => h3.gridDisk(t.h3_index, 1).some(n => n !== t.h3_index && !ownedSet.has(n)))
                    .map(t => t.h3_index)
            );

            // Recruit locations: capital + completed military buildings
            const recruitLocations = [];
            if (capitalH3) recruitLocations.push(capitalH3);
            for (const t of territories) {
                if (t.h3_index !== capitalH3 &&
                    t.building_type_name === 'military' &&
                    t.existing_building_id &&
                    !t.is_under_construction) {
                    recruitLocations.push(t.h3_index);
                }
            }

            // Owns a division of its own (a conquered fief may still sit in someone else's)
            const hasPagus = (await client.query(
                'SELECT 1 FROM political_divisions WHERE player_id = $1 LIMIT 1', [playerId]
            )).rows.length > 0;

            return {
                gold, capitalH3, territories, ownedSet,
                candidateSet: [...candidateSet],
                frontierSet,
                totalFoodStored, foodGoldRatio,
                totalPopulation, garrisonTarget, totalTroops,
                recruitLocations,
                hasPagus,
            };
        } finally {
            client.release();
        }
    }

    /**
     * Fase A — Construcción circular: Market en capital → Church en interior → Barracks en frontera.
     * Solo un edificio por turno.
     */
    async _balancedConstruction(client, playerId, botName, state, turn) {
        if (state.gold < BALANCED.GOLD_TO_BUILD) return;

        let targetH3     = null;
        let buildingType = null; // 'economic' | 'religious' | 'military'

        const capitalTerr = state.territories.find(t => t.h3_index === state.capitalH3);
        if (capitalTerr && !capitalTerr.existing_building_id) {
            targetH3 = state.capitalH3;
            buildingType = 'economic';
        } else {
            // Interior: not frontier, not capital, no building
            const interiorNoBuild = state.territories.filter(
                t => t.h3_index !== state.capitalH3 &&
                     !state.frontierSet.has(t.h3_index) &&
                     !t.existing_building_id
            );
            if (interiorNoBuild.length > 0) {
                interiorNoBuild.sort((a, b) => (parseInt(b.population) || 0) - (parseInt(a.population) || 0));
                targetH3 = interiorNoBuild[0].h3_index;
                buildingType = 'religious';
            } else {
                // Frontier: pick closest to capital (well-connected, not bleeding edge)
                const frontierNoBuild = state.territories.filter(
                    t => state.frontierSet.has(t.h3_index) && !t.existing_building_id
                );
                if (frontierNoBuild.length > 0 && state.capitalH3) {
                    try {
                        frontierNoBuild.sort((a, b) => {
                            const dA = h3.gridDistance(state.capitalH3, a.h3_index);
                            const dB = h3.gridDistance(state.capitalH3, b.h3_index);
                            return dA - dB;
                        });
                    } catch { /* gridDistance may throw on mismatched resolutions */ }
                    targetH3 = frontierNoBuild[0].h3_index;
                    buildingType = 'military';
                }
            }
        }

        if (!targetH3 || !buildingType) return;

        const bldResult = await client.query(`
            SELECT b.id, b.name, b.gold_cost, b.construction_time_turns
            FROM buildings b
            JOIN building_types bt ON bt.building_type_id = b.type_id
            WHERE bt.name = $1
              AND b.required_building_id IS NULL
              AND (b.culture_id IS NULL OR b.culture_id = (SELECT culture_id FROM players WHERE player_id = $2))
            ORDER BY b.gold_cost ASC
            LIMIT 1
        `, [buildingType, playerId]);
        if (bldResult.rows.length === 0) return;

        const building = bldResult.rows[0];
        if (state.gold - parseInt(building.gold_cost) < BALANCED.GOLD_RESERVE) return;

        try {
            if (!(await this._botBuild(client, playerId, botName, targetH3, building.id, turn))) return;
            const emoji = { economic: '🏪', religious: '⛪', military: '🏰' }[buildingType] || '🏗️';
            Logger.bot(playerId, `[TURN ${turn}] ${emoji} Construyendo "${building.name}" en ${targetH3} (${buildingType})`);
        } catch (err) {
            if (err instanceof GameActionError) {
                Logger.bot(playerId, `[TURN ${turn}] ⚠️ Construcción rechazada: ${err.message}`);
            } else { throw err; }
        }
    }

    /**
     * Fase B — Reclutamiento de guarnición: solo recluta si las tropas actuales
     * están por debajo del 30% de la población total del reino.
     */
    async _balancedRecruitment(client, playerId, botName, state, turn) {
        if (state.recruitLocations.length === 0) return;
        if (state.totalTroops >= state.garrisonTarget) return;

        const freshGold   = await client.query(
            'SELECT gold FROM players WHERE player_id = $1 FOR NO KEY UPDATE', [playerId]
        );
        const currentGold = parseInt(freshGold.rows[0]?.gold) || 0;
        if (currentGold < BALANCED.GOLD_TO_RECRUIT) return;

        const unitResult = await pool.query(`
            SELECT ut.unit_type_id, COALESCE(r.amount, 0)::int AS gold_cost
            FROM unit_types ut
            LEFT JOIN unit_requirements r
              ON r.unit_type_id = ut.unit_type_id AND r.resource_type = 'gold'
            ORDER BY COALESCE(r.amount, 0) ASC
            LIMIT 1
        `);
        if (unitResult.rows.length === 0) return;

        const unitType      = unitResult.rows[0];
        const toRecruit     = Math.min(state.garrisonTarget - state.totalTroops, BALANCED.RECRUIT_QUANTITY);
        const totalGoldCost = unitType.gold_cost * toRecruit;

        if (currentGold < totalGoldCost + BALANCED.GOLD_RESERVE) return;

        // Find first location with sufficient population
        let recruitH3 = null;
        for (const locationH3 of state.recruitLocations) {
            const network      = await recruitmentNetwork.getConnectedNetwork(client, locationH3, playerId);
            const fiefPops     = await recruitmentNetwork.getFiefPopulations(client, network);
            const availablePop = recruitmentNetwork.calcRecruitablePool(fiefPops, await recruitmentNetwork.getCurrentTurn(client));
            if (availablePop >= toRecruit) {
                recruitH3 = locationH3;
                break;
            }
        }

        if (!recruitH3) {
            Logger.bot(playerId, `[TURN ${turn}] ⚖️ Sin población suficiente para guarnición`);
            return;
        }

        // _botTry: a refused recruitment must not roll back the whole bot turn
        const recruited = await this._botTry(client, playerId, turn, 'reclutar', () => executeRecruitment(
            client, playerId,
            { h3_index: recruitH3, unit_type_id: unitType.unit_type_id, quantity: toRecruit, army_name: 'Guardia Equilibrada' },
            { actorName: botName }
        ));
        if (!recruited) return;

        Logger.bot(playerId,
            `[TURN ${turn}] ⚖️ Reclutó ${toRecruit} tropas ` +
            `(guarnición: ${state.totalTroops + toRecruit}/${state.garrisonTarget})`
        );
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Ciclo guiado por IA (proveedor externo)
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Ciclo de turno guiado por un proveedor de IA (Gemini / OpenAI).
     * Usa el método de análisis del perfil para construir el contexto,
     * luego delega la decisión al proxy. Si el proxy devuelve 'procedural',
     * ejecuta el ciclo completo habitual del perfil.
     */
    async _processAIGuidedTurn(agent, turn) {
        const { player_id: playerId, ai_profile: profile, display_name: botName } = agent;

        // 1. Obtener estado del reino (análisis de solo lectura)
        let state;
        if (profile === 'farmer') {
            state = await this._farmerAnalysis(playerId);
        } else if (profile === 'expansionist') {
            state = await this._expansionistAnalysis(playerId);
        } else if (profile === 'balanced') {
            state = await this._balancedAnalysis(playerId);
        } else {
            return; // Perfil desconocido
        }

        if (!state || state.territories.length === 0) return;

        // 2. Solicitar decisión al proxy
        const decision = await aiProxy.requestDecision(playerId, profile, state, turn);

        // 3a. Fallback procedural si el proxy lo indica
        if (decision.mode === 'procedural') {
            if (profile === 'farmer') {
                await this._processFarmerTurn(agent, turn);
            } else if (profile === 'expansionist') {
                await this._processExpansionistTurn(agent, turn);
            } else if (profile === 'balanced') {
                await this._processBalancedTurn(agent, turn);
            }
            return;
        }

        // 3b. Ejecutar la acción decidida por la IA
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await this._executeAIDecision(client, playerId, botName, profile, state, decision.action, turn);
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            Logger.error(error, { context: 'AIManagerService._processAIGuidedTurn', playerId, turn });
        } finally {
            client.release();
        }
    }

    /**
     * Ejecuta la acción elegida por el LLM, enrutando al método de fase correcto
     * según el perfil y la acción indicada.
     *
     * @param {Object} client
     * @param {number} playerId
     * @param {string} profile  - 'farmer' | 'expansionist' | 'balanced'
     * @param {Object} state    - Estado pre-calculado por el análisis del perfil
     * @param {Object} action   - { action: string, params: {} }
     * @param {number} turn
     * @returns {Promise<void>}
     */
    async _executeAIDecision(client, playerId, botName, profile, state, action, turn) {
        switch (action.action) {

            case 'build':
                if (profile === 'expansionist') {
                    await this._expansionistConstruction(client, playerId, botName, state, turn);
                } else if (profile === 'balanced') {
                    await this._balancedConstruction(client, playerId, botName, state, turn);
                } else {
                    await this._farmerConstruction(client, playerId, botName, state, turn);
                }
                break;

            case 'recruit':
                // _farmerThreatResponse gestiona su propio cliente — usamos balancedRecruitment
                // para farmer en modo IA (interfaz compatible con client activo)
                if (profile === 'expansionist') {
                    await this._expansionistRecruitment(client, playerId, botName, state, turn);
                } else {
                    await this._balancedRecruitment(client, playerId, botName, state, turn);
                }
                break;

            case 'expand':
                if (profile === 'expansionist') {
                    await this._expansionistExpansion(client, playerId, botName, state, turn);
                } else if (profile === 'balanced') {
                    await this._balancedExpansion(client, playerId, botName, state, turn);
                } else {
                    await this._farmerExpansion(client, playerId, botName, state, turn);
                }
                break;

            case 'idle':
                Logger.bot(playerId, `[TURN ${turn}] 💤 Decidió descansar (idle) este turno`);
                break;

            default:
                Logger.bot(playerId, `[TURN ${turn}] ⚠️ Acción desconocida: ${action.action}. Ignorando.`);
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Expansión / Conquista
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Queries the DB for candidate expansion hexes and scores them by resources.
     * Returns sorted array (best first).
     *
     * @param {string[]} candidates - h3_index values to check
     * @param {number}   playerId
     * @param {boolean}  aggressive  - if true, enemy-owned hexes are also included
     * @param {Set}      ownedSet    - set of h3_index already owned by this bot (for adjacency scoring)
     * @param {Object}   weights     - { resource: number, adjacency: number }
     * @returns {Object[]}
     */
    async _loadCandidateHexes(candidates, playerId, aggressive = false, ownedSet = new Set(), weights = { resource: 1.0, adjacency: 0 }) {
        if (!candidates || candidates.length === 0) return [];

        const result = await pool.query(`
            SELECT m.h3_index, m.player_id,
                   COALESCE(tt.food_output,   0) AS food_output,
                   COALESCE(tt.wood_output,   0) AS wood_output,
                   COALESCE(tt.stone_output,  0) AS stone_output,
                   COALESCE(tt.iron_output,   0) AS iron_output,
                   COALESCE(tt.movement_cost, 1) AS movement_cost
            FROM h3_map m
            JOIN terrain_types tt ON tt.terrain_type_id = m.terrain_type_id
            WHERE m.h3_index = ANY($1)
              AND COALESCE(tt.movement_cost, 1) >= 0
        `, [candidates]);

        const rows = result.rows.filter(r =>
            aggressive
                ? (r.player_id === null || Number(r.player_id) !== Number(playerId))
                : r.player_id === null
        );

        return rows.sort((a, b) => {
            const resourceA = a.food_output * 3 + a.wood_output * 2 + a.stone_output + a.iron_output * 1.5;
            const resourceB = b.food_output * 3 + b.wood_output * 2 + b.stone_output + b.iron_output * 1.5;
            // Adjacency bonus: count neighbors already owned by this bot (max 6)
            const adjA = ownedSet.size > 0
                ? h3.gridDisk(a.h3_index, 1).filter(n => n !== a.h3_index && ownedSet.has(n)).length
                : 0;
            const adjB = ownedSet.size > 0
                ? h3.gridDisk(b.h3_index, 1).filter(n => n !== b.h3_index && ownedSet.has(n)).length
                : 0;
            const scoreA = weights.resource * resourceA + weights.adjacency * adjA;
            const scoreB = weights.resource * resourceB + weights.adjacency * adjB;
            return scoreB - scoreA;
        });
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Acciones del bot — siempre por las mismas funciones que el jugador
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Runs fn inside a SAVEPOINT so a rejected action never aborts the bot's
     * whole transaction. GameActionError (a rule said no) is logged and returns null.
     */
    async _botTry(client, playerId, turn, label, fn) {
        const sp = `bot_${label.replace(/[^a-z0-9_]/gi, '_')}`;
        await client.query(`SAVEPOINT ${sp}`);
        try {
            const out = await fn();
            await client.query(`RELEASE SAVEPOINT ${sp}`);
            return out;
        } catch (err) {
            await client.query(`ROLLBACK TO SAVEPOINT ${sp}`).catch(() => {});
            if (err instanceof GameActionError) {
                Logger.bot(playerId, `[TURN ${turn}] ${label}: rechazado — ${err.message}`);
                return null;
            }
            throw err;
        }
    }

    /**
     * Take a hex the way a player would:
     *   · free land → colonize it with gold (executeClaim);
     *   · foreign land → an army must stand on it (executeFiefConquest); if none is there,
     *     the biggest idle field army gets a move order (executeMoveOrder) and the bot
     *     tries again on a later cycle, once the turn engine has walked it there.
     *
     * @returns {{ action: 'claim'|'conquer'|'move'|'marching'|null, done: boolean, result?: string }}
     */
    async _botTakeHex(client, playerId, botName, targetH3, turn, opts = {}) {
        const { stance = 'bold', minDispatch = 0 } = opts;
        const meta = { actorName: botName };
        const ownerRes = await client.query('SELECT player_id FROM h3_map WHERE h3_index = $1', [targetH3]);
        if (ownerRes.rows.length === 0) return { action: null, done: false };
        const owner = ownerRes.rows[0].player_id;
        if (Number(owner) === Number(playerId)) return { action: null, done: false };

        // Free land: colonize
        if (owner === null) {
            const r = await this._botTry(client, playerId, turn, 'colonizar',
                () => executeClaim(client, playerId, { h3_index: targetH3 }, meta));
            if (!r) return { action: null, done: false };
            Logger.bot(playerId, `[TURN ${turn}] Colonizó ${targetH3} (-${r.cost} oro)`);
            return { action: 'claim', done: true };
        }

        // Foreign land of a protected new player: the conquest would be refused, so do not
        // even march there (same rule as players, checked again by executeFiefConquest)
        const protection = await newbieProtection.checkAttack(client, playerId, owner);
        if (!protection.ok) {
            Logger.bot(playerId, `[TURN ${turn}] ${targetH3}: señor protegido, se descarta`);
            return { action: null, done: false };
        }

        // No conquest right (no own fief and no free land next to it): drop it and start
        // again from a target that has one
        if (this._isSkipped(playerId, targetH3, turn)) return { action: null, done: false };
        if (!(await hasConquestRight(client, playerId, targetH3))) {
            this._skipTarget(playerId, targetH3, turn);
            Logger.bot(playerId, `[TURN ${turn}] ${targetH3}: no linda con un feudo propio ni con tierra libre, se busca otro objetivo`);
            return { action: null, done: false };
        }

        // Foreign land: is one of our field armies already standing on it?
        const here = await client.query(`
            SELECT a.army_id
            FROM armies a JOIN troops t ON t.army_id = a.army_id
            WHERE a.player_id = $1 AND a.h3_index = $2 AND a.is_garrison = FALSE AND COALESCE(a.is_naval, FALSE) = FALSE
            GROUP BY a.army_id
            HAVING SUM(t.quantity) > 0
            ORDER BY SUM(t.quantity) DESC
            LIMIT 1
        `, [playerId, targetH3]);
        if (here.rows.length > 0) {
            const armyId = here.rows[0].army_id;

            // An enemy army on the fief blocks the conquest: fight it first
            const enemy = await client.query(`
                SELECT a.army_id FROM armies a LEFT JOIN troops t ON t.army_id = a.army_id
                WHERE a.h3_index = $1 AND (a.player_id != $2 OR a.player_id IS NULL)
                  AND COALESCE(a.is_naval, FALSE) = FALSE
                GROUP BY a.army_id ORDER BY COALESCE(SUM(t.quantity), 0) DESC LIMIT 1
            `, [targetH3, playerId]);
            if (enemy.rows.length > 0) {
                return this._botEngageArmy(client, playerId, botName, armyId, enemy.rows[0].army_id, targetH3, turn, stance);
            }

            const r = await this._botTry(client, playerId, turn, 'conquistar',
                () => executeFiefConquest(client, playerId, { army_id: armyId, h3_index: targetH3 }, meta));
            if (!r) return { action: null, done: false };
            Logger.bot(playerId, `[TURN ${turn}] Conquista de ${targetH3}: ${r.result} (bajas ${r.attacker_losses}, milicia ${r.militia_count})`);
            if (r.result === 'defeat' && !r.army_destroyed) await this._botRetreatHome(client, playerId, botName, armyId, turn);
            return { action: 'conquer', done: r.territory_claimed, result: r.result };
        }

        // Already marching there?
        const marching = await client.query(
            'SELECT 1 FROM armies WHERE player_id = $1 AND destination = $2 LIMIT 1',
            [playerId, targetH3]
        );
        if (marching.rows.length > 0) return { action: 'marching', done: false };

        // Send the biggest idle field army: not still recovering from a battle (attacking
        // then would abandon its wounded) and big enough to be worth sending
        const idle = await client.query(`
            SELECT a.army_id
            FROM armies a JOIN troops t ON t.army_id = a.army_id
            WHERE a.player_id = $1 AND a.is_garrison = FALSE AND a.destination IS NULL AND COALESCE(a.is_naval, FALSE) = FALSE
              AND a.transported_by IS NULL AND COALESCE(a.battle_recovery_turns_left, 0) = 0
            GROUP BY a.army_id
            HAVING SUM(t.quantity) > GREATEST($2::int - 1, 0)
            ORDER BY SUM(t.quantity) DESC
            LIMIT 1
        `, [playerId, minDispatch]);
        if (idle.rows.length === 0) return { action: null, done: false };

        const r = await this._botTry(client, playerId, turn, 'marchar',
            () => executeMoveOrder(client, playerId, { army_id: idle.rows[0].army_id, target_h3: targetH3 }, meta));
        if (!r) return { action: null, done: false };
        Logger.bot(playerId, `[TURN ${turn}] Ejército en marcha hacia ${targetH3} (${r.steps} pasos)`);
        return { action: 'move', done: false };
    }

    /**
     * Our army stands on a fief held by an enemy army: size it up with a reconnaissance
     * (what a player can do; it only tells a size band) and attack it, with the same
     * functions a player uses.
     *   · bold (expansionist): attacks unless the scouts saw a bigger army than its own;
     *     with no report (the scouts failed) it attacks anyway.
     *   · cautious (balanced): attacks only with a report of an army it outnumbers
     *     BALANCED_ATTACK_ADVANTAGE times.
     * A target not attacked is skipped for a while. A defeated army goes home to rearm.
     */
    async _botEngageArmy(client, playerId, botName, armyId, enemyArmyId, targetH3, turn, stance) {
        const ScoutingService = require('./ScoutingService');
        const CombatService   = require('./CombatService');

        const ownRes = await client.query(`
            SELECT COALESCE(SUM(t.quantity), 0)::int AS total
            FROM armies a JOIN troops t ON t.army_id = a.army_id
            WHERE a.player_id = $1 AND a.h3_index = $2 AND COALESCE(a.is_naval, FALSE) = FALSE
        `, [playerId, targetH3]);
        const rawTroops = ownRes.rows[0]?.total ?? 0;

        // Supply line: an unsupplied side fights at half attack and defence. The bot weighs
        // its strength by it, with the information a player sees (both sides' fiefs are on
        // the map), counting an unsupplied army as half its size.
        const enemyOwner = await client.query('SELECT player_id FROM armies WHERE army_id = $1', [enemyArmyId]);
        const ownSupplied   = (await getArmySupply(client, targetH3, playerId)).supplied;
        const enemySupplied = (await getArmySupply(client, targetH3, enemyOwner.rows[0]?.player_id ?? null)).supplied;
        const supplyFactor  = (ownSupplied ? 1 : 0.5) / (enemySupplied ? 1 : 0.5);
        const ownTroops     = Math.round(rawTroops * supplyFactor);
        const supplyNote    = supplyFactor === 1 ? '' : ` [suministro: propio ${ownSupplied ? 'sí' : 'no'}, enemigo ${enemySupplied ? 'sí' : 'no'} → fuerza efectiva ${ownTroops}]`;

        const scout = await this._botTry(client, playerId, turn, 'reconocer',
            () => ScoutingService.executeColocatedScout(client, playerId, { army_id: armyId, target_army_id: enemyArmyId }));
        const band = scout?.scouted ? ScoutingService.SCOUT_TIERS[scout.tier] : null;
        const seen = scout?.scouted ? `tamaño ${scout.tier}` : 'sin reconocimiento';

        const attack = stance === 'cautious'
            ? band !== null && ownTroops >= band.max * BALANCED_ATTACK_ADVANTAGE
            : band === null || ownTroops >= band.min;
        if (!attack) {
            this._skipTarget(playerId, targetH3, turn);
            Logger.bot(playerId, `[TURN ${turn}] 🛡️ ${targetH3}: ejército enemigo (${seen}) demasiado fuerte para ${rawTroops} hombres${supplyNote}, se busca otro objetivo`);
            return { action: null, done: false };
        }

        const r = await this._botTry(client, playerId, turn, 'atacar',
            () => CombatService.executeAttack(client, playerId, { army_id: armyId }));
        if (!r) return { action: null, done: false };

        const outcome = !r.battle ? 'none'
            : r.battle.isDraw ? 'draw'
            : r.battle.winner?.id === r.attacker.army_id ? 'victory' : 'defeat';
        Logger.bot(playerId, `[TURN ${turn}] ⚔️ Ataca al ejército en ${targetH3} (${seen}, ${rawTroops} hombres${supplyNote}): ${outcome}`);
        if (outcome === 'defeat') await this._botRetreatHome(client, playerId, botName, r.attacker.army_id, turn);
        return { action: 'attack', done: false, result: outcome };
    }

    /** A beaten army marches back to the capital to rearm (recruits join it there). */
    async _botRetreatHome(client, playerId, botName, armyId, turn) {
        const cap = await client.query('SELECT capital_h3 FROM players WHERE player_id = $1', [playerId]);
        const capital = cap.rows[0]?.capital_h3;
        if (!capital) return;
        const at = await client.query('SELECT h3_index FROM armies WHERE army_id = $1 AND player_id = $2', [armyId, playerId]);
        if (at.rows.length === 0 || at.rows[0].h3_index === capital) return;
        const r = await this._botTry(client, playerId, turn, 'replegarse',
            () => executeMoveOrder(client, playerId, { army_id: armyId, target_h3: capital }, { actorName: botName }));
        if (r) Logger.bot(playerId, `[TURN ${turn}] ↩️ Derrotado: el ejército vuelve a la capital a rearmarse (${r.steps} pasos)`);
    }

    /** Field armies resting at the capital merge into one (the reserve), like a player would. */
    async _botMergeAtCapital(client, playerId, botName, capitalH3, turn) {
        if (!capitalH3) return;
        const res = await client.query(`
            SELECT a.army_id FROM armies a LEFT JOIN troops t ON t.army_id = a.army_id
            WHERE a.player_id = $1 AND a.h3_index = $2 AND a.is_garrison = FALSE
              AND COALESCE(a.is_naval, FALSE) = FALSE AND a.destination IS NULL
            GROUP BY a.army_id ORDER BY COALESCE(SUM(t.quantity), 0) DESC
        `, [playerId, capitalH3]);
        if (res.rows.length < 2) return;
        const r = await this._botTry(client, playerId, turn, 'fusionar',
            () => executeMergeArmies(client, playerId, { army_id: res.rows[0].army_id, h3_index: capitalH3 }, { actorName: botName }));
        if (r) Logger.bot(playerId, `[TURN ${turn}] 🔗 Fusiona ${r.dissolved.length} ejército(s) en "${r.hostName}" en la capital`);
    }

    /**
     * Make sure a builder (constructor) is standing on h3, like a player must.
     * Returns true if one is there now; otherwise sends an idle one or hires one at the
     * capital and sends it, and returns false (try again on a later cycle).
     */
    async _botEnsureBuilder(client, playerId, botName, h3Target, turn) {
        const meta = { actorName: botName };
        const here = await client.query(
            'SELECT id FROM workers WHERE player_id = $1 AND h3_index = $2 AND transported_by IS NULL LIMIT 1',
            [playerId, h3Target]
        );
        if (here.rows.length > 0) return true;

        const coming = await client.query(
            'SELECT 1 FROM workers WHERE player_id = $1 AND destination_h3 = $2 LIMIT 1',
            [playerId, h3Target]
        );
        if (coming.rows.length > 0) return false;

        // Nearest idle builder
        const idle = await client.query(
            'SELECT id, h3_index FROM workers WHERE player_id = $1 AND destination_h3 IS NULL AND transported_by IS NULL',
            [playerId]
        );
        let workerId = null;
        let best = Infinity;
        for (const w of idle.rows) {
            let d = Infinity;
            try { d = h3.gridDistance(w.h3_index, h3Target); } catch { /* incompatible cells */ }
            if (d < best) { best = d; workerId = w.id; }
        }

        if (!workerId) {
            // Hire at the capital (always a valid hiring place)
            const capRes = await client.query('SELECT capital_h3 FROM players WHERE player_id = $1', [playerId]);
            const capital = capRes.rows[0]?.capital_h3;
            if (!capital) return false;
            const types = await WorkerModel.GetWorkerTypes();
            const builderType = types.rows[0];
            if (!builderType) return false;
            const hired = await this._botTry(client, playerId, turn, 'contratar',
                () => buyWorker(client, playerId, { h3_index: capital, worker_type_id: builderType.id }, meta));
            if (!hired) return false;
            Logger.bot(playerId, `[TURN ${turn}] Contrató un constructor en ${capital}`);
            if (capital === h3Target) return true;
            workerId = hired.worker_id;
        }

        const sent = await this._botTry(client, playerId, turn, 'enviar_constructor',
            () => executeWorkerDestination(client, playerId, { worker_id: workerId, destination_h3: h3Target }, meta));
        if (sent) Logger.bot(playerId, `[TURN ${turn}] Constructor en camino hacia ${h3Target}`);
        return false;
    }

    /**
     * Start a construction exactly like a player: a builder must be on the hex.
     * Returns true if the construction started; false while the builder is on its way.
     * Throws GameActionError if the construction itself is refused (callers log it).
     */
    async _botBuild(client, playerId, botName, h3Target, buildingId, turn) {
        const ready = await this._botEnsureBuilder(client, playerId, botName, h3Target, turn);
        if (!ready) return false;
        await executeConstruction(client, playerId, { h3_index: h3Target, building_id: buildingId }, { actorName: botName });
        return true;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Shared — Fortaleza (prerequisito de comarca)
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Builds the military chain in the capital: base military building first, then its
     * fortress upgrade (the culture's level-2 military building). Buildings are identified
     * by type and prerequisite, never by name.
     */
    async _botBuildFortaleza(client, playerId, botName, state, goldThreshold, turn) {
        const capitalH3 = state.capitalH3;
        if (!capitalH3) return;

        const goldRow = await client.query('SELECT gold, culture_id FROM players WHERE player_id = $1', [playerId]);
        const currentGold = parseInt(goldRow.rows[0]?.gold) || 0;
        const cultureId = goldRow.rows[0]?.culture_id;
        if (currentGold < goldThreshold || !cultureId) return;

        const fortress = await KingdomModel.GetMilitaryLvl2Building(client, cultureId);
        if (!fortress) return;

        // What stands in the capital?
        const capBld = await client.query(`
            SELECT fb.building_id, fb.is_under_construction
            FROM fief_buildings fb WHERE fb.h3_index = $1
        `, [capitalH3]);
        const current = capBld.rows[0];
        if (current?.building_id === fortress.id) return;          // already there (or being built)
        if (current?.is_under_construction) return;                 // wait for the current works

        let targetBuilding;
        if (current?.building_id === fortress.required_building_id) {
            targetBuilding = fortress;                               // base done → upgrade
        } else if (!current) {
            const base = await client.query('SELECT id, gold_cost FROM buildings WHERE id = $1', [fortress.required_building_id]);
            targetBuilding = base.rows[0];                           // empty capital → base first
        } else {
            return;                                                  // capital holds another building
        }
        if (!targetBuilding || currentGold - parseInt(targetBuilding.gold_cost) < 2_000) return;

        const isUpgrade = targetBuilding.id === fortress.id;
        // _botTry (savepoint): a refused works never leaves half-applied writes in the bot turn
        const started = await this._botTry(client, playerId, turn, 'fortaleza_capital', async () => {
            if (isUpgrade) {
                // Base building → fortress: same upgrade action a player uses (needs a builder)
                const ready = await this._botEnsureBuilder(client, playerId, botName, capitalH3, turn);
                if (ready) await executeBuildingUpgrade(client, playerId, { h3_index: capitalH3 }, { actorName: botName });
                return ready;
            }
            return this._botBuild(client, playerId, botName, capitalH3, targetBuilding.id, turn);
        });
        if (started) Logger.bot(playerId, `[TURN ${turn}] Inició ${isUpgrade ? 'la fortaleza' : 'el edificio militar'} en la capital ${capitalH3}`);
    }

    /**
     * Once the first division is founded, fiefs that no division can take stay free (see
     * joinAdjacentDivision). When enough of them form one block, builds the military chain
     * (base building, then its fortress upgrade) in the middle of that block, so that
     * _botFoundPagus can proclaim a new division there. Same actions a player uses.
     */
    async _botBuildPagusFortress(client, playerId, botName, goldThreshold, turn) {
        const goldRow = await client.query('SELECT gold, culture_id FROM players WHERE player_id = $1', [playerId]);
        const currentGold = parseInt(goldRow.rows[0]?.gold) || 0;
        const cultureId = goldRow.rows[0]?.culture_id;
        if (currentGold < goldThreshold || !cultureId) return;

        const fortress = await KingdomModel.GetMilitaryLvl2Building(client, cultureId);
        if (!fortress) return;

        const freeRes = await client.query(`
            SELECT m.h3_index
            FROM h3_map m
            LEFT JOIN territory_details td ON td.h3_index = m.h3_index
            WHERE m.player_id = $1 AND td.division_id IS NULL
        `, [playerId]);
        const free = new Set(freeRes.rows.map(r => r.h3_index));
        if (free.size < PAGUS_FORTRESS_MIN_FREE) return;
        const freeList = [...free];

        // Military buildings the bot already has (any state), to respect the distance rule
        const milRes = await client.query(`
            SELECT fb.h3_index, fb.building_id, fb.is_under_construction
            FROM fief_buildings fb
            JOIN buildings b ON b.id = fb.building_id
            JOIN h3_map m ON m.h3_index = fb.h3_index
            WHERE m.player_id = $1 AND b.type_id = 1
        `, [playerId]);

        // A military chain already in the free land: wait for it, or upgrade its base
        const inFree = milRes.rows.filter(r => free.has(r.h3_index));
        if (inFree.some(r => r.is_under_construction || r.building_id === fortress.id)) return;
        let target = inFree.find(r => r.building_id === fortress.required_building_id)?.h3_index ?? null;
        let isUpgrade = target !== null;

        if (!target) {
            // A builder already heading into the free land keeps its destination
            const dest = await client.query(
                'SELECT destination_h3 FROM workers WHERE player_id = $1 AND destination_h3 = ANY($2::text[]) LIMIT 1',
                [playerId, freeList]
            );
            const builtHexes = new Set((await client.query(
                'SELECT h3_index FROM fief_buildings WHERE h3_index = ANY($1::text[])', [freeList]
            )).rows.map(r => r.h3_index));
            const tooClose = (h) => milRes.rows.some(r => {
                try { return h3.gridDistance(h, r.h3_index) <= 3; } catch { return false; }
            });

            const pending = dest.rows[0]?.destination_h3;
            if (pending && !builtHexes.has(pending) && !tooClose(pending)) {
                target = pending;
            } else {
                // Middle of the block: the free fief with most free fiefs around it
                let bestScore = -1;
                for (const h of freeList) {
                    if (builtHexes.has(h) || tooClose(h)) continue;
                    const score = h3.gridDisk(h, 3).filter(n => free.has(n)).length;
                    if (score > bestScore) { bestScore = score; target = h; }
                }
                if (target && findContiguousFiefs(free, target, PAGUS_FORTRESS_MIN_FREE).length < PAGUS_FORTRESS_MIN_FREE) {
                    target = null;                                   // free land too scattered
                }
            }
            if (!target) return;
        }

        const building = isUpgrade
            ? fortress
            : (await client.query('SELECT id, gold_cost FROM buildings WHERE id = $1', [fortress.required_building_id])).rows[0];
        if (!building || currentGold - parseInt(building.gold_cost) < 2_000) return;

        const started = await this._botTry(client, playerId, turn, 'fortaleza_comarca', async () => {
            if (isUpgrade) {
                const ready = await this._botEnsureBuilder(client, playerId, botName, target, turn);
                if (ready) await executeBuildingUpgrade(client, playerId, { h3_index: target }, { actorName: botName });
                return ready;
            }
            return this._botBuild(client, playerId, botName, target, building.id, turn);
        });
        if (started) {
            Logger.bot(playerId, `[TURN ${turn}] Inició ${isUpgrade ? 'la fortaleza' : 'el edificio militar'} para una nueva comarca en ${target} (${free.size} feudos libres)`);
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Shared — Fundación de comarca
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Proclaims a division from a finished fortress that is not in any division yet,
     * through the same executeProclaimDivision a player uses. The noble rank is left to
     * the monthly rank system (no direct promotion).
     */
    async _botFoundPagus(playerId, botName, turn) {
        const client = await pool.connect();
        let divisionId = null;
        try {
            await client.query('BEGIN');
            const fortressRes = await client.query(`
                SELECT m.h3_index
                FROM h3_map m
                JOIN fief_buildings fb ON fb.h3_index = m.h3_index
                JOIN buildings b ON b.id = fb.building_id
                LEFT JOIN territory_details td ON td.h3_index = m.h3_index
                WHERE m.player_id = $1
                  AND b.type_id = 1 AND b.required_building_id IS NOT NULL
                  AND fb.is_under_construction = FALSE
                  AND td.division_id IS NULL
                LIMIT 1
            `, [playerId]);
            if (fortressRes.rows.length === 0) { await client.query('ROLLBACK'); return; }

            const r = await this._botTry(client, playerId, turn, 'proclamar',
                () => executeProclaimDivision(client, playerId, { capital_h3: fortressRes.rows[0].h3_index }, { actorName: botName }));
            if (!r) { await client.query('ROLLBACK'); return; }
            await client.query('COMMIT');
            divisionId = r.division.id;
            Logger.bot(playerId, `[TURN ${turn}] Proclamó la comarca "${r.division.name}" (${r.fiefCount} feudos)`);
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            Logger.error(error, { context: 'AIManagerService._botFoundPagus', playerId, turn });
        } finally {
            client.release();
        }
        if (divisionId) await MapService.generateDivisionBoundary(divisionId).catch(() => {});
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Fase C Agricultor — Expansión conservadora
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Phase C — Farmer expansion: only unclaimed hexes, only when well-funded
     * and with enough troops to keep home territory defended.
     */
    async _farmerExpansion(client, playerId, botName, state, turn) {
        // Re-read gold (construction phase may have spent some)
        const goldRow = await client.query('SELECT gold FROM players WHERE player_id = $1', [playerId]);
        const currentGold = parseInt(goldRow.rows[0]?.gold) || 0;
        if (currentGold < FARMER.GOLD_TO_EXPAND) return;

        // Don't expand if we can't defend our existing territory
        if (state.totalTroops < FARMER.MIN_TROOPS_EXPAND) {
            Logger.bot(playerId, `[TURN ${turn}] 🌾 Sin tropas suficientes para expandir (${state.totalTroops}/${FARMER.MIN_TROOPS_EXPAND})`);
            return;
        }

        // Modo cierre de huecos: si tiene suficientes territorios y aún no hay pagus,
        // priorizar hexes rodeados de territorio propio (adyacencia ≥ 3 vecinos propios).
        let weights = FARMER.SCORE_WEIGHTS;
        if (!state.hasPagus && state.territories.length >= FARMER.PAGUS_MIN_TERRITORIES) {
            const hasGaps = state.candidateSet.some(hex => {
                const owned = h3.gridDisk(hex, 1).filter(n => n !== hex && state.ownedSet.has(n));
                return owned.length >= 3;
            });
            if (hasGaps) {
                weights = FARMER.PAGUS_GAP_WEIGHTS;
                Logger.bot(playerId, `[TURN ${turn}] 🔲 Agricultor: modo cierre de huecos activo`);
            }
        }

        const scored = await this._loadCandidateHexes(state.candidateSet, playerId, false, state.ownedSet, weights);
        if (scored.length === 0) return;

        await this._botTakeHex(client, playerId, botName, scored[0].h3_index, turn);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Fase A0 Expansionista — Incursión a capitales de pagus enemigas
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Fase A0 — Incursión a capitales de pagus enemigas.
     *
     * Selecciona el objetivo de alta prioridad: la capital de pagus enemiga
     * más cercana al territorio propio. Luego:
     *   · Si es adyacente (está en candidateSet) → ataque directo.
     *   · Si no es adyacente → conquista el hex adyacente más cercano a la capital
     *     para abrir un corredor (carving turno a turno).
     *
     * No actúa si no hay ejército, ni si la capital está demasiado lejos (> MAX_RAID_DISTANCE).
     *
     * @returns {boolean} true si se tomó alguna acción
     */
    async _expansionistCapitalRaid(client, playerId, botName, state, turn) {
        const MAX_RAID_DISTANCE = 20; // Ignora capitales muy lejanas

        if (!state.enemyCapitals || state.enemyCapitals.length === 0) return false;

        // 1. Seleccionar objetivo: capital más cercana dentro del rango
        const reachable = state.enemyCapitals
            .filter(c => c.distance <= MAX_RAID_DISTANCE && !this._isSkipped(playerId, c.capital_h3, turn))
            .sort((a, b) => a.distance - b.distance);

        if (reachable.length === 0) return false;
        const target = reachable[0];
        const targetH3 = target.capital_h3;

        const candidateSet = new Set(state.candidateSet);

        // 2. Si la capital ya es adyacente → atacar directamente
        if (candidateSet.has(targetH3)) {
            Logger.bot(playerId, `[TURN ${turn}] ⚔️ Asaltando capital de pagus ${targetH3} (adyacente)`);
            const result = await this._botTakeHex(client, playerId, botName, targetH3, turn, EXP_TAKE_OPTS);
            return result.action !== null;
        }

        // 3. No es adyacente: encontrar el mejor hex candidato que minimice distancia a la capital
        //    Entre todos los candidatos (incluidos enemigos), tomar el más cercano al objetivo.
        //    Excluimos hexes de agua (movement_cost < 0) para no mover tropas terrestres al mar.
        const landCandidates = await pool.query(`
            SELECT m.h3_index
            FROM h3_map m
            JOIN terrain_types tt ON tt.terrain_type_id = m.terrain_type_id
            WHERE m.h3_index = ANY($1) AND tt.movement_cost >= 0
        `, [state.candidateSet]);
        const landCandidateSet = new Set(landCandidates.rows.map(r => r.h3_index));

        const candidatesWithDist = state.candidateSet
            .filter(hex => landCandidateSet.has(hex) && !this._isSkipped(playerId, hex, turn))
            .map(hex => {
                let dist = Infinity;
                try { dist = h3.gridDistance(hex, targetH3); } catch { /* ignora */ }
                return { hex, dist };
            }).filter(c => c.dist < Infinity);

        if (candidatesWithDist.length === 0) return false;

        candidatesWithDist.sort((a, b) => a.dist - b.dist);
        const stepHex = candidatesWithDist[0].hex;

        // Verificar que el hex no es propio (podría aparecer por rounding)
        if (state.ownedSet.has(stepHex)) return false;

        Logger.bot(playerId, `[TURN ${turn}] ➡️ Avanzando hacia capital ${targetH3} (dist: ${target.distance}) — paso en ${stepHex}`);
        const result = await this._botTakeHex(client, playerId, botName, stepHex, turn, EXP_TAKE_OPTS);
        return result.action !== null;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Fase A Expansionista — Expansión agresiva
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Phase A — Expansionist expansion: highest priority action.
     * Prefers unclaimed hexes; attacks enemy fiefs if none are available.
     */
    async _expansionistExpansion(client, playerId, botName, state, turn) {
        // Modo cierre de huecos: si tiene suficientes territorios O está al límite de ejércitos
        // y aún no tiene pagus — priorizar hexes contiguos para completar el bloque de señorío.
        let weights = EXPANSIONIST.SCORE_WEIGHTS;
        if (!state.hasPagus && (state.territories.length >= EXPANSIONIST.PAGUS_MIN_TERRITORIES || state.atArmyLimit)) {
            const hasGaps = state.candidateSet.some(hex => {
                const owned = h3.gridDisk(hex, 1).filter(n => n !== hex && state.ownedSet.has(n));
                return owned.length >= 3;
            });
            if (hasGaps) {
                weights = EXPANSIONIST.PAGUS_GAP_WEIGHTS;
                Logger.bot(playerId, `[TURN ${turn}] 🔲 Expansionista: modo cierre de huecos activo (ejércitos: ${state.fieldArmyCount}/${state.armyLimit})`);
            }
        }

        const scored = (await this._loadCandidateHexes(state.candidateSet, playerId, true, state.ownedSet, weights))
            .filter(c => !this._isSkipped(playerId, c.h3_index, turn));
        if (scored.length === 0) return;

        await this._botTakeHex(client, playerId, botName, scored[0].h3_index, turn, EXP_TAKE_OPTS);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Fase B Equilibrado — Expansión selectiva
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Phase B — Balanced expansion: only unclaimed hexes, only when well-funded.
     */
    async _balancedExpansion(client, playerId, botName, state, turn) {
        const goldRow = await client.query('SELECT gold FROM players WHERE player_id = $1', [playerId]);
        const currentGold = parseInt(goldRow.rows[0]?.gold) || 0;
        if (currentGold < BALANCED.GOLD_TO_EXPAND) return;

        // Modo cierre de huecos: si tiene suficientes territorios y aún no hay pagus.
        let weights = BALANCED.SCORE_WEIGHTS;
        if (!state.hasPagus && state.territories.length >= BALANCED.PAGUS_MIN_TERRITORIES) {
            const hasGaps = state.candidateSet.some(hex => {
                const owned = h3.gridDisk(hex, 1).filter(n => n !== hex && state.ownedSet.has(n));
                return owned.length >= 3;
            });
            if (hasGaps) {
                weights = BALANCED.PAGUS_GAP_WEIGHTS;
                Logger.bot(playerId, `[TURN ${turn}] 🔲 Equilibrado: modo cierre de huecos activo`);
            }
        }

        const scored = await this._loadCandidateHexes(state.candidateSet, playerId, false, state.ownedSet, weights);
        if (scored.length > 0) {
            await this._botTakeHex(client, playerId, botName, scored[0].h3_index, turn);
            return;
        }

        // No free land left around: conquer a neighbour's fief, cautiously (an army on it is
        // only attacked when the scouts saw a much smaller one)
        const foreign = (await this._loadCandidateHexes(state.candidateSet, playerId, true, state.ownedSet, weights))
            .filter(c => c.player_id !== null && !this._isSkipped(playerId, c.h3_index, turn));
        if (foreign.length === 0) return;
        Logger.bot(playerId, `[TURN ${turn}] ⚖️ Sin tierra libre: intenta conquistar ${foreign[0].h3_index}`);
        await this._botTakeHex(client, playerId, botName, foreign[0].h3_index, turn, BALANCED_TAKE_OPTS);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PRIVADO: Helpers
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Encuentra un hex colonizable y con producción de comida > 0 para spawn.
     * Devuelve uno aleatoriamente entre los 20 mejores candidatos.
     */
    async _findSuitableSpawnHex(client) {
        const result = await client.query(`
            SELECT m.h3_index
            FROM h3_map m
            JOIN terrain_types tt ON m.terrain_type_id = tt.terrain_type_id
            WHERE m.player_id IS NULL
              AND COALESCE(tt.is_colonizable, TRUE) = TRUE
              AND tt.food_output > 0
            ORDER BY RANDOM()
            LIMIT 20
        `);
        return result.rows[0]?.h3_index || null;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PÚBLICO: Eliminación de un agente
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Elimina un agente IA del sistema de juego:
     *   1. Verifica que el jugador existe y es un bot no borrado.
     *   2. Elimina ejércitos (cascade → troops, army_routes).
     *   3. Elimina mensajes enviados o recibidos.
     *   4. Elimina notificaciones y estadísticas de uso de IA.
     *   5. Elimina edificios de sus feudos.
     *   6. Libera sus feudos (player_id = NULL en h3_map).
     *   7. Marca al jugador como deleted = TRUE y borra capital_h3.
     *
     * @param {number} botId - player_id del agente IA
     * @returns {{ success: boolean, message: string, botName: string }}
     */
    async deleteAgent(botId) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');

            // 1. Verificar que es un bot activo
            const check = await client.query(
                `SELECT display_name, is_ai, deleted FROM players WHERE player_id = $1`,
                [botId]
            );
            if (check.rows.length === 0) {
                await client.query('ROLLBACK');
                return { success: false, message: 'Agente no encontrado' };
            }
            const { display_name: botName, is_ai, deleted } = check.rows[0];
            if (!is_ai) {
                await client.query('ROLLBACK');
                return { success: false, message: 'El jugador indicado no es un agente IA' };
            }
            if (deleted) {
                await client.query('ROLLBACK');
                return { success: false, message: `El agente "${botName}" ya ha sido eliminado` };
            }

            // 2. Eliminar ejércitos (cascade → troops, army_routes)
            await client.query('DELETE FROM armies WHERE player_id = $1', [botId]);

            // 3. Eliminar mensajes
            await client.query(
                'DELETE FROM messages WHERE sender_id = $1 OR receiver_id = $1',
                [botId]
            );

            // 4. Eliminar notificaciones y estadísticas de IA
            await client.query('DELETE FROM notifications WHERE player_id = $1', [botId]);
            await client.query('DELETE FROM ai_usage_stats WHERE bot_id = $1', [botId]);

            // 5. Eliminar edificios de sus feudos (antes de liberar la propiedad)
            await client.query(
                `DELETE FROM fief_buildings
                 WHERE h3_index IN (SELECT h3_index FROM h3_map WHERE player_id = $1)`,
                [botId]
            );

            // 6. Liberar feudos
            await client.query('UPDATE h3_map SET player_id = NULL WHERE player_id = $1', [botId]);

            // 7. Soft-delete del jugador
            await client.query(
                `UPDATE players SET deleted = TRUE, capital_h3 = NULL WHERE player_id = $1`,
                [botId]
            );

            await client.query('COMMIT');

            Logger.action(
                `[ACTION][Admin]: Agente IA "${botName}" (id=${botId}) eliminado del sistema`,
                { player_id: botId }
            );
            return { success: true, message: `Agente "${botName}" eliminado correctamente`, botName };

        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            Logger.error(error, { context: 'AIManagerService.deleteAgent', botId });
            return { success: false, message: error.message };
        } finally {
            client.release();
        }
    }
}

module.exports = new AIManagerService();
