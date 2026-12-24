/**
 * visibility.js — fog of war
 *
 * What a player can see: everything within range of their armies, fiefs, standalone
 * characters, workers and fleets. Shared by every endpoint that shows other players'
 * armies or fiefs, so they all hide the same things.
 */
const h3 = require('h3-js');
const GAME_CONFIG    = require('../config/constants.js');
const ArmyModel      = require('../models/ArmyModel.js');
const CharacterModel = require('../models/CharacterModel.js');
const WorkerModel    = require('../models/WorkerModel.js');

const FLEET_DETECTION_RANGE = 10;

/** @returns {Promise<Array<{ h3: string, range: number }>>} */
async function getVisionSources(playerId) {
    const [armies, fiefs, characters, workers, fleets] = await Promise.all([
        ArmyModel.GetPlayerArmiesWithDetection(playerId),
        ArmyModel.GetPlayerFiefPositions(playerId),
        CharacterModel.getStandalonePositions(playerId),
        WorkerModel.GetPlayerWorkerPositions(playerId),
        ArmyModel.GetPlayerFleetPositions(playerId),
    ]);
    return [
        ...armies.map(a => ({ h3: a.h3_index, range: a.detection_range })),
        ...fiefs.map(f => ({ h3: f, range: GAME_CONFIG.MILITARY.FIEF_DETECTION_RANGE })),
        ...characters.map(c => ({ h3: c, range: GAME_CONFIG.CHARACTERS.DETECTION_RANGE })),
        ...workers.map(w => ({ h3: w.h3_index, range: w.detection_range })),
        ...fleets.map(f => ({ h3: f, range: FLEET_DETECTION_RANGE })),
    ].filter(s => s.h3);
}

/** Every hex the player can see */
async function getVisibleHexes(playerId) {
    const visible = new Set();
    for (const s of await getVisionSources(playerId)) {
        h3.gridDisk(s.h3, s.range).forEach(hex => visible.add(hex));
    }
    return visible;
}

/** Whether one hex is inside the player's vision (cheaper than building the whole set) */
async function isHexVisible(playerId, hex) {
    for (const s of await getVisionSources(playerId)) {
        try {
            if (h3.gridDistance(s.h3, hex) <= s.range) return true;
        } catch { /* too far apart or across a pentagon: not in range */ }
    }
    return false;
}

module.exports = { getVisibleHexes, isHexVisible, FLEET_DETECTION_RANGE };
