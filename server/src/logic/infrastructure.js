/**
 * Calculate the cost for upgrading a building
 * @param {string} buildingType - Type of building
 * @param {number} currentLevel - Current level of building
 * @param {Object} config - Game configuration
 * @returns {number} Upgrade cost
 */
function calculateUpgradeCost(buildingType, currentLevel, config) {
    if (buildingType === 'farm') return calculateFarmUpgradeCost(currentLevel, config);

    let baseCost;
    if (buildingType === 'port') {
        baseCost = config.buildings?.port_base_cost || 10000;
    } else {
        baseCost = config.infrastructure.upgrade_cost_gold_base;
    }

    return baseCost * Math.pow(2, currentLevel);
}

/**
 * Validate if a building can be upgraded in a specific territory
 * @param {string} buildingType - Type of building
 * @param {Object} territory - Territory details
 * @returns {string|null} Error message or null if valid
 */
const FARM_MAX_LEVEL = 5;

// Whitelist of upgradable infrastructure. The type is interpolated into a column
// name (`${type}_level`), so anything outside this list must be rejected.
const UPGRADABLE_TYPES = Object.freeze(['farm', 'lumber', 'mine', 'port']);

function isUpgradableType(buildingType) {
    return typeof buildingType === 'string' && UPGRADABLE_TYPES.includes(buildingType);
}

function validateUpgrade(buildingType, territory) {
    if (!isUpgradableType(buildingType)) {
        return 'Tipo de mejora no válido.';
    }
    if (!territory) {
        return 'Territorio no encontrado.';
    }
    if (buildingType === 'farm') {
        if (!territory.food_output || territory.food_output <= 0) {
            return 'Este terreno no es apto para granjas. No tiene producción de alimentos.';
        }
        if ((territory.farm_level || 0) >= FARM_MAX_LEVEL) {
            return 'La granja ya está al nivel máximo.';
        }
    } else if (buildingType === 'lumber') {
        if (!territory.wood_output || territory.wood_output <= 0) {
            return 'No hay bosques en esta casilla. El aserradero requiere terreno forestal.';
        }
    } else if (buildingType === 'mine') {
        if (!territory.discovered_resource || territory.discovered_resource === 'none') {
            return 'No se han descubierto recursos mineros en este territorio. Debes explorarlo primero.';
        }
    } else if (buildingType === 'port') {
        if (!territory.is_coast && territory.terrain_type !== 'Coast') {
            return 'Los puertos solo pueden construirse en territorios costeros.';
        }
    }

    return null;
}

/**
 * Calculate the cost for upgrading a farm
 * @param {number} currentLevel - Current farm level
 * @param {Object} config - Game configuration
 * @returns {number} Upgrade cost
 */
function calculateFarmUpgradeCost(currentLevel, config) {
    const baseCost = config.infrastructure?.farm_upgrade_base_cost || 3000;
    return baseCost * Math.pow(2, currentLevel);
}

/**
 * Cost of raising one farm from `fromLevel` to `toLevel` (sum of every intermediate step).
 */
function calculateFarmRangeCost(fromLevel, toLevel, config) {
    let cost = 0;
    for (let l = fromLevel; l < toLevel; l++) cost += calculateFarmUpgradeCost(l, config);
    return cost;
}

/**
 * Validates the bulk-upgrade filter (query string or body).
 * @param {{from_level?:any, to_level?:any, terrain?:string}} input
 * @param {Object} terrainGroups - GAME_CONFIG.TERRAIN_GROUPS
 * @returns {{ error: string } | { from: number, to: number, terrain: string, terrainIds: number[]|null }}
 */
function parseFarmUpgradeFilter(input, terrainGroups) {
    const from = Number.parseInt(input?.from_level, 10);
    const terrain = input?.terrain || 'all';

    if (!Number.isInteger(from)) return { error: 'Indica el nivel de origen.' };
    if (from < 0 || from >= FARM_MAX_LEVEL) return { error: `El nivel de origen debe estar entre 0 y ${FARM_MAX_LEVEL - 1}.` };
    // Only one level per upgrade: the target is always from + 1
    const to = from + 1;
    if (input?.to_level !== undefined && Number.parseInt(input.to_level, 10) !== to) {
        return { error: 'Solo se puede subir un nivel cada vez.' };
    }
    if (terrain !== 'all' && !terrainGroups[terrain]) return { error: 'Tipo de terreno no válido.' };

    return { from, to, terrain, terrainIds: terrain === 'all' ? null : terrainGroups[terrain].ids };
}

/**
 * Plan for raising every candidate (all at `from` level) up to `to` level.
 * @param {Array<{h3_index: string}>} candidates - eligible fiefs at the origin level
 */
function planFarmUpgradeRange(candidates, from, to, config) {
    const unit_cost = calculateFarmRangeCost(from, to, config);
    return {
        h3_indices: candidates.map(c => c.h3_index),
        count: candidates.length,
        unit_cost,
        total_cost: unit_cost * candidates.length,
    };
}

module.exports = {
    FARM_MAX_LEVEL,
    UPGRADABLE_TYPES,
    isUpgradableType,
    calculateUpgradeCost,
    calculateFarmUpgradeCost,
    calculateFarmRangeCost,
    parseFarmUpgradeFilter,
    planFarmUpgradeRange,
    validateUpgrade
};
