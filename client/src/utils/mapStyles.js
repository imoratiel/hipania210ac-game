/**
 * mapStyles.js
 * Funciones y constantes para los estilos visuales del mapa
 */

// "Tabula aenea": own territory in verdigris, rivals in antique red/earth pigments.
// Fills stay light so the terrain underneath remains readable; the outer outline of each
// realm is drawn separately (renderTerritoryOutlines in MapViewer).
const OWN_FILL    = '#4f8f7f'; // cardenillo
const OWN_OUTLINE = '#7cc0ac'; // cardenillo claro (legible sobre el terreno)
const OUTLINE_UNDER = '#2a211a'; // umbra: trazo inferior que separa el contorno del terreno
const INNER_GRID  = '#2a211a'; // líneas tenues entre hexágonos de un mismo dominio

// Pigmentos para rivales (se asignan por player_id); todos legibles con el trazo inferior oscuro
const ENEMY_PALETTE = [
  '#d0533e', // Minio
  '#c2414f', // Carmín
  '#b5603a', // Almagre claro
  '#a8324a', // Rubia
  '#9b5a8a', // Púrpura de Tiro
  '#c9773a', // Ocre rojo
  '#8c2f23', // Almagre oscuro
];

/**
 * Asigna un color de la paleta enemiga de forma determinista según player_id.
 * El mismo player_id siempre recibe el mismo color en cualquier sesión.
 */
function getEnemyColor(playerId) {
  const idx = Math.abs(playerId * 2654435761 >>> 0) % ENEMY_PALETTE.length;
  return ENEMY_PALETTE[idx];
}

/**
 * Colour of a realm's outer outline.
 * @returns {{ color: string, under: string }}
 */
export function getTerritoryOutlineStyle(ownerId, currentPlayerId) {
  return {
    color: ownerId === currentPlayerId ? OWN_OUTLINE : getEnemyColor(ownerId),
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
    fillColor = getEnemyColor(hex.player_id);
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
