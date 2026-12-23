/**
 * Bounding-box parsing for the map endpoints (/map/region, /map/armies, /map/buildings, /map/workers).
 *
 * polygonToCells builds every cell of the box synchronously on the event loop, so the box
 * must be bounded before the call: a whole-world box at resolution 7 is ~98M cells.
 * The client only asks for boxes from zoom 11 up (about 2.6° x 1.5° on a 4K screen),
 * so the limits below leave a wide margin for normal play.
 */
const h3 = require('h3-js');

const MAP_RESOLUTION = 7;      // h3_map stores resolution-7 cells
const MAX_LAT_SPAN   = 4;      // degrees
const MAX_LNG_SPAN   = 6;      // degrees (~75k cells at Hispania's latitude)

/**
 * @param {object} query - req.query
 * @returns {{ error: string } | { tooLarge: true } | { bounds: object }}
 */
function parseBounds(query) {
    const keys = ['minLat', 'maxLat', 'minLng', 'maxLng'];
    if (keys.some(k => query[k] === undefined || query[k] === '')) {
        return { error: 'Faltan los límites de la zona del mapa.' };
    }
    const b = Object.fromEntries(keys.map(k => [k, Number(query[k])]));
    if (keys.some(k => !Number.isFinite(b[k]))
        || b.minLat < -90 || b.maxLat > 90 || b.minLng < -180 || b.maxLng > 180
        || b.minLat >= b.maxLat || b.minLng >= b.maxLng) {
        return { error: 'Los límites de la zona del mapa no son válidos.' };
    }
    if (b.maxLat - b.minLat > MAX_LAT_SPAN || b.maxLng - b.minLng > MAX_LNG_SPAN) {
        return { tooLarge: true };
    }
    return { bounds: b };
}

/** Resolution-7 cells inside an already validated box */
function cellsInBounds(b) {
    const polygon = [
        [b.minLat, b.minLng], [b.minLat, b.maxLng],
        [b.maxLat, b.maxLng], [b.maxLat, b.minLng],
    ];
    return h3.polygonToCells(polygon, MAP_RESOLUTION);
}

module.exports = { parseBounds, cellsInBounds, MAP_RESOLUTION, MAX_LAT_SPAN, MAX_LNG_SPAN };
