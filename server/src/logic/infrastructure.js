/**
 * Calculate the cost for upgrading a building
 * @param {string} buildingType - Type of building
 * @param {number} currentLevel - Current level of building
 * @param {Object} config - Game configuration
 * @returns {number} Upgrade cost
 */
function calculateUpgradeCost(buildingType, currentLevel, config) {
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

function validateUpgrade(buildingType, territory) {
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
 * Plan for upgrading every eligible farm of a player by one level.
 * @param {Array<{h3_index: string, farm_level: number}>} candidates - eligible fiefs
 * @param {Object} config - Game configuration
 * @returns {{ h3_indices: string[], count: number, total_cost: number }}
 */
function planFarmUpgradeAll(candidates, config) {
    const total_cost = candidates.reduce(
        (sum, c) => sum + calculateFarmUpgradeCost(c.farm_level || 0, config), 0
    );
    return { h3_indices: candidates.map(c => c.h3_index), count: candidates.length, total_cost };
}

module.exports = {
    FARM_MAX_LEVEL,
    calculateUpgradeCost,
    calculateFarmUpgradeCost,
    planFarmUpgradeAll,
    validateUpgrade
};
