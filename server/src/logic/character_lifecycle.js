'use strict';

/**
 * character_lifecycle.js
 *
 * Ciclo anual de los personajes: envejecimiento, muerte natural y nacimientos.
 * Se llama desde turn_engine una vez al año (dayOfYear === 1).
 *
 * Reglas:
 *  - Cada personaje envejece 1 año en su mes de nacimiento.
 *  - Se tira la probabilidad de muerte natural según la edad.
 *  - Una tirada de nacimiento al año por familia (BIRTH_ROLL_MONTH), 60%.
 *  - Solo pueden ser padres los adultos vivos entre FERTILE_MIN_AGE y FERTILE_MAX_AGE.
 *  - Límite de personajes = 7 + noble_rank.level_order del jugador; quien aún no
 *    tiene hijos vivos puede superarlo para que ninguna rama se extinga.
 */

const { Logger }              = require('../utils/logger');
const CharacterModel          = require('../models/CharacterModel');
const NotificationService     = require('../services/NotificationService');
const CharacterNameGenerator  = require('./CharacterNameGenerator');

// ── Probabilidad de muerte natural por tramo de edad ─────────────────────────
const NATURAL_DEATH_RATES = [
    { minAge: 90, rate: 0.65 },
    { minAge: 80, rate: 0.40 },
    { minAge: 70, rate: 0.20 },
    { minAge: 60, rate: 0.08 },
    { minAge: 50, rate: 0.02 },
];

function getNaturalDeathRate(age) {
    for (const { minAge, rate } of NATURAL_DEATH_RATES) {
        if (age >= minAge) return rate;
    }
    return 0;
}

// ── Nacimientos ───────────────────────────────────────────────────────────────
const BIRTH_ROLL_MONTH  = 1;    // one birth roll per family and year
const BIRTH_CHANCE      = 0.60;
const FERTILE_MIN_AGE   = 18;
const FERTILE_MAX_AGE   = 45;
const MAX_MINORS_PER_PARENT = 2;
const MAX_LEADER_CHILDREN   = 3; // from then on births go to younger branches

// ── Límite de personajes ──────────────────────────────────────────────────────
const BASE_CHARACTER_LIMIT = 7;

async function getCharacterLimit(client, playerId) {
    const r = await client.query(`
        SELECT COALESCE(nr.level_order, 0) AS level_order
        FROM players p
        LEFT JOIN noble_ranks nr ON nr.id = p.noble_rank_id
        WHERE p.player_id = $1
    `, [playerId]);
    const levelOrder = r.rows[0]?.level_order ?? 0;
    return BASE_CHARACTER_LIMIT + levelOrder;
}

// ── Ciclo anual ───────────────────────────────────────────────────────────────

/**
 * Procesa los cumpleaños del mes actual: envejece a todos los personajes cuyo
 * birth_month coincide con el mes de juego actual.
 * Usa idempotencia en game_config para ejecutarse UNA VEZ por mes,
 * independientemente del día en que se llame.
 *
 * @param {Object} client       - Cliente PostgreSQL dentro de transacción
 * @param {number} currentTurn  - Turno actual
 * @param {number} currentMonth - Mes de juego actual (1-12)
 * @param {number} currentYear  - Año de juego actual
 */
async function processCharacterLifecycle(client, currentTurn, currentMonth, currentYear) {
    const idempotencyKey = `${currentYear}-${currentMonth}`;

    // Verificar si ya se procesó este mes
    const check = await client.query(`
        SELECT value FROM game_config
        WHERE "group" = 'system' AND key = 'last_lifecycle_month'
    `);
    if (check.rows[0]?.value === idempotencyKey) return;

    // Marcar como procesado
    await client.query(`
        INSERT INTO game_config ("group", key, value)
        VALUES ('system', 'last_lifecycle_month', $1)
        ON CONFLICT ("group", key) DO UPDATE SET value = $1
    `, [idempotencyKey]);

    Logger.action(`[CharacterLifecycle] Procesando mes ${idempotencyKey}`);

    // Todos los jugadores activos, humanos y bots (mismas reglas), salvo borrados o exiliados
    const playersResult = await client.query(`
        SELECT p.player_id, p.culture_id, p.capital_h3,
               COALESCE(p.display_name, p.username) AS linaje
        FROM players p
        WHERE COALESCE(p.deleted, FALSE) = FALSE
          AND (p.is_exiled = FALSE OR p.is_exiled IS NULL)
    `);

    for (const player of playersResult.rows) {
        await _processPlayerCharacters(client, player, currentTurn, currentMonth);
    }
}

async function _processPlayerCharacters(client, player, currentTurn, currentMonth) {
    const { player_id, culture_id, linaje } = player;

    const allAlive = await CharacterModel.getAllAliveByPlayer(client, player_id);

    // Solo los personajes que cumplen años este mes
    const characters = allAlive.filter(c => (c.birth_month ?? 1) === currentMonth);

    // Living family after this month's birthdays and deaths (used for births)
    const alive = new Map(allAlive.map(c => [c.id, { ...c }]));

    for (const char of characters) {
        // 1. Envejecer
        await CharacterModel.incrementAge(client, char.id);
        const newAge = char.age + 1;
        alive.get(char.id).age = newAge;

        // 2. Mayoría de edad: posicionar en capital y notificar al llegar a 16
        if (newAge === 16) {
            if (player.capital_h3) {
                await client.query(
                    'UPDATE characters SET h3_index = $1 WHERE id = $2',
                    [player.capital_h3, char.id]
                );
            }
            await NotificationService.createSystemNotification(
                player_id, 'Dinastía',
                `👑 **${char.name}** ha alcanzado la mayoría de edad y puede comandar ejércitos.`,
                currentTurn
            );
        }

        // 3. Muerte natural (solo adultos ≥ 50)
        const rate = getNaturalDeathRate(newAge);
        if (rate > 0 && Math.random() < rate) {
            await _handleNaturalDeath(client, player_id, char, currentTurn);
            alive.delete(char.id);
            // Succession changes leader/heir flags: reload them (ages are already updated in DB)
            if (char.is_main_character || char.is_heir) {
                const fresh = await CharacterModel.getAllAliveByPlayer(client, player_id);
                for (const f of fresh) {
                    const known = alive.get(f.id);
                    if (known) Object.assign(known, { is_main_character: f.is_main_character, is_heir: f.is_heir });
                }
            }
            continue;
        }

        // 4. Nacimiento forzado al llegar a 40 sin hijos vivos
        if (newAge === 40 && char.is_main_character) {
            const hasChildren = [...alive.values()].some(c => c.parent_character_id === char.id);
            if (!hasChildren) {
                await _tryBirth(client, player, [...alive.values()], currentTurn, currentMonth, true);
            }
        }
    }

    // 5. Tirada anual de nacimiento
    if (currentMonth === BIRTH_ROLL_MONTH) {
        await _tryBirth(client, player, [...alive.values()], currentTurn, currentMonth, false);
    }
}

async function _handleNaturalDeath(client, player_id, char, currentTurn) {
    await CharacterModel.killCharacter(client, char.id);

    Logger.action(`[CharacterLifecycle] Muerte natural: ${char.name} (id=${char.id}, age=${char.age + 1}), player=${player_id}`);

    await NotificationService.createSystemNotification(
        player_id, 'Dinastía',
        `⚰️ **${char.name}** ha fallecido de muerte natural a los ${char.age + 1} años.`,
        currentTurn
    );

    // Sucesión automática
    if (char.is_main_character) {
        const newLeader = await CharacterModel.promoteHeirToLeader(client, player_id);
        if (newLeader) {
            await NotificationService.createSystemNotification(
                player_id, 'Dinastía',
                `👑 **${newLeader.name}** asume el liderazgo de la facción.`,
                currentTurn
            );
            // Asignar nuevo heredero entre los adultos restantes
            const newHeir = await CharacterModel.assignBestAsHeir(client, player_id);
            if (newHeir) {
                await NotificationService.createSystemNotification(
                    player_id, 'Dinastía',
                    `🔱 **${newHeir.name}** es designado nuevo heredero.`,
                    currentTurn
                );
            } else {
                await NotificationService.createSystemNotification(
                    player_id, 'Dinastía',
                    `⚠️ **Crisis dinástica**: no hay adultos disponibles para ser heredero.`,
                    currentTurn
                );
            }
        } else {
            // Sin heredero
            const bestAdult = await CharacterModel.assignBestAsHeir(client, player_id);
            if (bestAdult) {
                // Promoverlo directamente a líder
                await client.query(
                    'UPDATE characters SET is_heir = FALSE, is_main_character = TRUE WHERE id = $1',
                    [bestAdult.id]
                );
                await NotificationService.createSystemNotification(
                    player_id, 'Dinastía',
                    `👑 **${bestAdult.name}** asume el liderazgo ante la ausencia de heredero.`,
                    currentTurn
                );
            } else {
                await NotificationService.createSystemNotification(
                    player_id, 'Dinastía',
                    `☠️ **Crisis dinástica grave**: no hay adultos para liderar la facción.`,
                    currentTurn
                );
            }
        }
    } else if (char.is_heir) {
        const newHeir = await CharacterModel.assignBestAsHeir(client, player_id);
        if (newHeir) {
            await NotificationService.createSystemNotification(
                player_id, 'Dinastía',
                `🔱 **${newHeir.name}** pasa a ser el nuevo heredero.`,
                currentTurn
            );
        } else {
            await NotificationService.createSystemNotification(
                player_id, 'Dinastía',
                `⚠️ No hay adultos disponibles para ser heredero.`,
                currentTurn
            );
        }
    }
}

/**
 * Tries to add a child to the family.
 * @param {Array} characters - living family members (ages already updated this month)
 * @param {boolean} forced   - skip the probability roll (leader reaching 40 childless)
 */
async function _tryBirth(client, player, characters, currentTurn, currentMonth, forced = false) {
    const { player_id, culture_id, linaje, capital_h3 } = player;

    const childrenOf = id => characters.filter(c => c.parent_character_id === id);
    const minorsOf   = id => childrenOf(id).filter(c => c.age < 16).length;
    const isFertile  = c => c.age >= FERTILE_MIN_AGE && c.age <= FERTILE_MAX_AGE;

    // Candidates: fertile adults without too many minors at home
    const candidates = characters.filter(c => isFertile(c) && minorsOf(c.id) < MAX_MINORS_PER_PARENT);
    if (candidates.length === 0) return;

    // The leader fathers the first children; once they have enough (or grandchildren),
    // births go to the other branches of the family
    const leader = characters.find(c => c.is_main_character) ?? null;
    let father = null;
    if (leader && candidates.includes(leader)) {
        const leaderChildren = childrenOf(leader.id);
        const isGrandparent  = leaderChildren.some(child => childrenOf(child.id).length > 0);
        if (forced || (leaderChildren.length < MAX_LEADER_CHILDREN && !isGrandparent)) father = leader;
    }
    if (!father) {
        const others = candidates.filter(c => c !== leader);
        if (others.length === 0) return;
        father = others[Math.floor(Math.random() * others.length)];
    }

    // Family limit; whoever has no living children yet may exceed it so no branch dies out
    if (childrenOf(father.id).length > 0) {
        const limit = await getCharacterLimit(client, player_id);
        if (characters.length >= limit) return;
    }

    if (!forced && Math.random() >= BIRTH_CHANCE) return;

    const childGender = Math.random() < 0.5 ? 'M' : 'F';
    const childAge    = 0;
    const childName   = CharacterNameGenerator.generate(culture_id, childGender, linaje);

    const child = await CharacterModel.create(client, {
        player_id,
        name:                childName,
        age:                 childAge,
        health:              100,
        level:               10,
        personal_guard:      0,
        is_main_character:   false,
        is_heir:             false,
        parent_character_id: father.id,
        h3_index:            capital_h3 ?? null,
        birth_turn:          currentTurn,
        birth_month:         currentMonth,
        gender:              childGender,
        xp:                  0,
    });

    Logger.action(`[CharacterLifecycle] Nacimiento: ${childName} (id=${child.id}), padre=${father.name}, player=${player_id}`);

    await NotificationService.createSystemNotification(
        player_id, 'Dinastía',
        `🍼 Ha nacido **${childName}**, ${childGender === 'M' ? 'hijo' : 'hija'} de **${father.name}**.`,
        currentTurn
    );
}

module.exports = { processCharacterLifecycle };

