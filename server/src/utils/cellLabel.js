'use strict';

const h3 = require('h3-js');

/**
 * Human-readable position of an H3 cell for player-facing messages:
 * "41,44° N, 4,87° O". Falls back to the raw index if it cannot be decoded.
 */
function cellLabel(h3Index) {
    try {
        const [lat, lng] = h3.cellToLatLng(h3Index);
        const fmt = (v) => Math.abs(v).toFixed(2).replace('.', ',');
        return `${fmt(lat)}° ${lat >= 0 ? 'N' : 'S'}, ${fmt(lng)}° ${lng >= 0 ? 'E' : 'O'}`;
    } catch {
        return String(h3Index);
    }
}

module.exports = { cellLabel };
