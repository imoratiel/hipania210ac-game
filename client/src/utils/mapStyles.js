/**
 * mapStyles.js
 * Funciones y constantes para los estilos visuales del mapa
 */

// Realm colours depend on who is looking:
//   · own realm → always green
//   · friendly realms (alianza, protección, hospitium, mercenariado) → blue family
//   · everyone else → its base colour (players.color), which the server picks from a
//     palette with no greens or blues so that neighbours differ (server/src/logic/realmColors.js)
// Fills stay light so the terrain underneath remains readable; the outer outline of each
// realm is drawn separately (renderTerritoryOutlines in MapViewer).
const OWN_FILL    = '#2e9d48'; // verde
const OWN_OUTLINE = '#8be08f'; // verde claro (legible sobre el terreno)
const OUTLINE_UNDER = '#2a211a'; // umbra: trazo inferior que separa el contorno del terreno
const INNER_GRID  = '#2a211a'; // líneas tenues entre hexágonos de un mismo dominio

// Friendly realms: shades of blue, so two friends side by side still differ
const FRIEND_PALETTE = ['#1e63c8', '#3fa0e6', '#5b5fd6', '#1d8fb0'];

// Fallback when a realm has no usable base colour (old rows, default grey)
const FALLBACK_PALETTE = ['#c62828', '#ef6c00', '#f9a825', '#6a1b9a', '#d81b60', '#8d6e63'];

const hashIdx = (playerId, n) => Math.abs(playerId * 2654435761 >>> 0) % n;

/** Players friendly to the viewer; set by MapViewer from /api/relations/my. */
let friendlyRealms = new Set();

/** @param {Iterable<number>} playerIds */
export function setFriendlyRealms(playerIds) {
  friendlyRealms = new Set([...playerIds].map(Number));
}

/**
 * Colour of a realm as seen by the current player.
 * @param {number}      ownerId
 * @param {number}      currentPlayerId
 * @param {string|null} baseColor - players.color of the owner
 */
export function getRealmColor(ownerId, currentPlayerId, baseColor = null) {
  if (ownerId === currentPlayerId) return OWN_FILL;
  if (friendlyRealms.has(Number(ownerId))) return FRIEND_PALETTE[hashIdx(ownerId, FRIEND_PALETTE.length)];
  if (baseColor && /^#[0-9a-f]{6}$/i.test(baseColor) && baseColor.toLowerCase() !== '#cccccc') return baseColor;
  return FALLBACK_PALETTE[hashIdx(ownerId, FALLBACK_PALETTE.length)];
}

/**
 * Colour of a realm's outer outline.
 * @returns {{ color: string, under: string }}
 */
export function getTerritoryOutlineStyle(ownerId, currentPlayerId, baseColor = null) {
  return {
    color: ownerId === currentPlayerId ? OWN_OUTLINE : getRealmColor(ownerId, currentPlayerId, baseColor),
    under: OUTLINE_UNDER,
  };
}

/**
 * Calcula los estilos de relleno para un hexágono
 * @param {Object} hex - Datos del hexágono desde la API
 * @param {Object} config - Configuración { playerId, showTerrainLayer, isPoliticalView }
 * @returns {Object} { fillColor, fillOpacity }
 */
export function getHexagonFillStyle(hex, config) {
  const { playerId, showTerrainLayer } = config;

  const isMyTerritory = hex.player_id === playerId;
  const terrainColor = hex.terrain_color || hex.color || '#9e9e9e';

  let fillColor = showTerrainLayer ? terrainColor : '#606060';
  let fillOpacity = 1.0;

  if (isMyTerritory) {
    // Multiplied by the transparency slider (default 40 %): ~0.24, a light tint over the terrain
    fillColor = OWN_FILL;
    fillOpacity = 0.6;
  } else if (hex.player_id) {
    fillColor = getRealmColor(hex.player_id, playerId, hex.player_color);
    fillOpacity = 0.6;
  } else if (!showTerrainLayer) {
    fillOpacity = 0.7;
  }

  return { fillColor, fillOpacity };
}

/**
 * Calcula los estilos de borde para un hexágono
 * @param {Object} hex - Datos del hexágono desde la API
 * @param {Object} config - Configuración { playerId, isPoliticalView, isHighRes }
 * @returns {Object} { borderColor, borderWeight }
 */
export function getHexagonBorderStyle(hex, config) {
  const { playerId, isHighRes } = config;

  const hasRoad = hex.has_road || false;
  const isMyTerritory = hex.player_id === playerId;
  const terrainColor = hex.terrain_color || hex.color || '#9e9e9e';

  let borderColor = terrainColor;
  let borderWeight = isHighRes ? 1.0 : 1.5;
  let borderOpacity = 0.8;

  if (hex.player_id) {
    // Owned cells: faint inner grid only; the realm outline is drawn as one shape
    borderColor = INNER_GRID;
    borderWeight = 1;
    borderOpacity = isMyTerritory ? 0.22 : 0.18;
  } else if (hasRoad) {
    borderColor = '#b8863b';
    borderWeight = 2;
  }

  return { borderColor, borderWeight, borderOpacity };
}

/**
 * Genera el HTML del icono SVG de estrella para capitales
 * @returns {String} HTML del icono
 */
export function getCapitalStarIconHTML() {
  return `
    <svg viewBox="0 0 24 24" width="32" height="32" style="filter: drop-shadow(0 0 3px rgba(0,0,0,0.8));">
      <path d="M12 .587l3.668 7.431 8.2 1.192-5.934 5.787 1.4 8.168L12 18.896l-7.335 3.869 1.4-8.168-5.934-5.787 8.2-1.192z"
            fill="#e2b54a" stroke="#8B4513" stroke-width="1.5"/>
    </svg>`;
}

/**
 * Calcula los estilos completos para un hexágono (fill + border)
 * @param {Object} hex - Datos del hexágono desde la API
 * @param {Object} config - Configuración completa
 * @returns {Object} { fillColor, fillOpacity, borderColor, borderWeight }
 */
export function getHexagonStyles(hex, config) {
  const fillStyle = getHexagonFillStyle(hex, config);
  const borderStyle = getHexagonBorderStyle(hex, config);

  return {
    ...fillStyle,
    ...borderStyle
  };
}
