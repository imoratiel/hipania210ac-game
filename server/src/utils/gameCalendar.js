'use strict';

/**
 * gameCalendar.js
 * Maps real-world Spain time (Europe/Madrid) to the combat window.
 *
 * Campaign (combat and rebellions allowed): 08:00–23:59 Madrid
 * Truce    (no combat, no rebellions):      00:00–07:59 Madrid
 *
 * This is independent of the game date, which advances one day per turn
 * (see turn_engine). HOUR_TO_MONTH is a legacy label kept in the API
 * response; the client no longer shows it to avoid two conflicting months.
 *
 * DST is handled automatically by the Europe/Madrid timezone.
 */

// First Spain hour of the campaign; the truce runs from 00:00 until this hour.
const CAMPAIGN_START_HOUR = 8;

// Index = Spain hour (0–23) → in-game month name
const HOUR_TO_MONTH = [
    'Noviembre', // 00:00–00:59
    'Noviembre', // 01:00–01:59
    'Diciembre', // 02:00–02:59
    'Diciembre', // 03:00–03:59
    'Enero',     // 04:00–04:59
    'Enero',     // 05:00–05:59
    'Febrero',   // 06:00–06:59
    'Febrero',   // 07:00–07:59
    'Marzo',     // 08:00–08:59  ← campaign starts
    'Marzo',     // 09:00–09:59
    'Abril',     // 10:00–10:59
    'Abril',     // 11:00–11:59
    'Mayo',      // 12:00–12:59
    'Mayo',      // 13:00–13:59
    'Junio',     // 14:00–14:59
    'Junio',     // 15:00–15:59
    'Julio',     // 16:00–16:59
    'Julio',     // 17:00–17:59
    'Agosto',    // 18:00–18:59
    'Agosto',    // 19:00–19:59
    'Septiembre', // 20:00–20:59
    'Septiembre', // 21:00–21:59
    'Octubre',   // 22:00–22:59
    'Octubre',   // 23:00–23:59
];

const CAMPAIGN_MONTHS = new Set([
    'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre'
]);

/**
 * Returns the current hour (0–23) in Spain (Europe/Madrid), DST-aware.
 */
function getSpainHour() {
    return parseInt(
        new Intl.DateTimeFormat('es-ES', {
            hour: 'numeric',
            hour12: false,
            timeZone: 'Europe/Madrid',
        }).format(new Date()),
        10
    );
}

/**
 * Returns the current in-game month name (e.g. "Julio", "Enero").
 */
function getCurrentGameMonth() {
    return HOUR_TO_MONTH[getSpainHour()];
}

/**
 * Returns true if it is currently campaign season (combat and rebellions allowed).
 * Campaign = 08:00–23:59 Spain time = March–October in-game.
 */
function isCampaignSeason() {
    return getSpainHour() >= CAMPAIGN_START_HOUR;
}

/**
 * Returns a full snapshot of the current calendar state.
 * Useful for the /api/game/season endpoint.
 */
function getSeasonSnapshot() {
    const spainHour  = getSpainHour();
    const month      = HOUR_TO_MONTH[spainHour];
    const campaign   = spainHour >= CAMPAIGN_START_HOUR;

    // Minutes until next season transition
    const now        = new Date();
    const spainNow   = new Date(now.toLocaleString('en-US', { timeZone: 'Europe/Madrid' }));
    const minutesNow = spainNow.getHours() * 60 + spainNow.getMinutes();
    const transition = campaign
        ? (24 * 60 - minutesNow)         // minutes until midnight (truce starts)
        : (CAMPAIGN_START_HOUR * 60 - minutesNow); // minutes until the campaign starts

    return {
        month,
        isCampaign: campaign,
        spainHour,
        nextTransitionMinutes: transition,
        nextSeason: campaign ? 'Tregua' : 'Campaña',
    };
}

/**
 * Returns the expected turn number based on wall clock time and the game epoch.
 * @param {number} epochMs  - game_epoch_timestamp as Unix ms (from DB)
 * @param {number} intervalMs - turn_duration_seconds * 1000
 * @returns {number} Expected turn number (>= 1)
 */
function calculateExpectedTurn(epochMs, intervalMs) {
    return Math.max(1, Math.floor((Date.now() - epochMs) / intervalMs) + 1);
}

/**
 * Returns milliseconds until the next exact multiple of intervalMs from the Unix epoch.
 * Keeps every turn aligned to wall-clock boundaries (:00/:10/:20 etc.) regardless of processing time.
 * @param {number} intervalMs
 * @returns {number}
 */
function msUntilNextBoundary(intervalMs) {
    const elapsed = Date.now() % intervalMs;
    return elapsed === 0 ? intervalMs : intervalMs - elapsed;
}

module.exports = { isCampaignSeason, getCurrentGameMonth, getSpainHour, getSeasonSnapshot, calculateExpectedTurn, msUntilNextBoundary, CAMPAIGN_MONTHS, CAMPAIGN_START_HOUR };
