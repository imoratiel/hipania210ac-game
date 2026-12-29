/**
 * RouteVisualizer.js
 * Módulo independiente para visualizar rutas de ejércitos en el mapa.
 *
 * Responsabilidad única: dibujar/limpiar líneas de ruta sobre Leaflet.
 * No contiene lógica de cálculo A* ni de estado del juego.
 *
 * Uso:
 *   import RouteVisualizer from '@/utils/RouteVisualizer.js';
 *   RouteVisualizer.init(map);                            // una vez al montar el mapa
 *   RouteVisualizer.drawPath(armyId, h3Path, currentH3); // cuando se recibe una ruta
 *   RouteVisualizer.clear();                              // para limpiar todo
 *
 * Visualización en dos segmentos:
 *   - Naranja sólido  → casillas del TURNO ACTUAL (velocidad del ejército, 4 si no se conoce)
 *   - Gris discontinuo → casillas de TURNOS FUTUROS (resto de la ruta)
 */

import L from 'leaflet';
import 'leaflet-polylinedecorator';
import { cellToLatLng, gridPathCells } from 'h3-js';

// Máximo de casillas que recorre un ejército por turno (debe coincidir con backend)
// (fallback cuando no se conoce la velocidad real: personajes, respuesta inmediata)
const DEFAULT_CELLS_PER_TURN = 4;

// Marca numerada donde termina cada jornada (turno) de marcha
const dayMarkerIcon = (day, isLast) => L.divIcon({
  className: 'route-day-marker',
  html: `<span style="display:flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:50%;` +
        `background:${isLast ? '#000' : '#f4ead7'};color:${isLast ? '#f4ead7' : '#000'};border:1.5px solid #000;` +
        `font:700 9px/1 sans-serif;">${day}</span>`,
  iconSize: [16, 16],
  iconAnchor: [8, 8]
});

// Segmento del turno actual: negro fino
const ROUTE_STYLE_CURRENT = {
  color: '#000000',
  weight: 2,
  opacity: 0.9,
  dashArray: '5, 8',
  pane: 'routePane'
};

// Segmento de turnos futuros: mismo estilo que el actual
const ROUTE_STYLE_FUTURE = {
  color: '#000000',
  weight: 2,
  opacity: 0.9,
  dashArray: '5, 8',
  pane: 'routePane'
};

// Ruta de constructores: azul discontinuo
const ROUTE_STYLE_WORKER = {
  color: '#3b82f6',
  weight: 2,
  opacity: 0.85,
  dashArray: '6, 7',
  pane: 'routePane'
};

class RouteVisualizer {
  constructor() {
    /** @type {L.LayerGroup|null} Capa Leaflet que contiene todas las polylines */
    this._routeLayer = null;

    /** @type {L.Map|null} Referencia al mapa Leaflet */
    this._map = null;

    /**
     * armyId → { current: L.Polyline|null, future: L.Polyline|null }
     * @type {Map<number|string, {current: L.Polyline|null, future: L.Polyline|null}>}
     */
    this._armyPolylines = new Map();

    /**
     * armyId → L.PolylineDecorator|null
     * @type {Map<number|string, L.PolylineDecorator|null>}
     */
    this._armyArrows = new Map();

    /**
     * armyId → L.Marker[] (marcas de fin de jornada)
     * @type {Map<number|string, L.Marker[]>}
     */
    this._armyDayMarkers = new Map();
  }

  /**
   * Inicializa el visualizador con la instancia del mapa.
   * Crea un pane dedicado y registra la capa de rutas.
   * Debe llamarse UNA VEZ después de crear el mapa.
   *
   * @param {L.Map} map - Instancia del mapa Leaflet
   */
  init(map) {
    if (this._routeLayer) {
      // Ya inicializado (hot-reload en dev)
      return;
    }

    // Crear pane dedicado con z-index entre el mapa base y las tropas
    if (!map.getPane('routePane')) {
      map.createPane('routePane');
      const pane = map.getPane('routePane');
      pane.style.zIndex = 600;          // entre starPane(650) y territoryPane(400)
      pane.style.pointerEvents = 'none'; // las líneas no deben interceptar clics en hexágonos
    }

    this._map = map;
    // L.layerGroup NO propaga pane a sus hijos — el pane va en cada L.polyline (via ROUTE_STYLE_*)
    this._routeLayer = L.layerGroup().addTo(map);
    console.log('[RouteVisualizer] Inicializado');
  }

  /**
   * Dibuja (o actualiza) la ruta de un ejército en el mapa.
   * Divide la ruta en dos segmentos visuales:
   *   - Segmento actual (casillas de este turno): naranja
   *   - Segmento futuro (resto): gris tenue
   * Si ya existía una ruta para ese ejército, se elimina antes de dibujar la nueva.
   *
   * @param {number|string} armyId   - ID del ejército
   * @param {string[]}      h3Path   - Array de índices H3 que forman la ruta (sin la posición actual)
   * @param {string}        currentH3 - Índice H3 de la posición actual del ejército
   * @param {number|null}   [cellsPerTurn] - Casillas que avanza por turno (unidad más lenta).
   *                                         Si se conoce, se marca dónde acaba cada jornada.
   */
  drawPath(armyId, h3Path, currentH3, cellsPerTurn = null) {
    if (!this._routeLayer) {
      console.warn('[RouteVisualizer] No inicializado — llama a init(map) primero');
      return;
    }

    // Eliminar líneas existentes para este ejército
    this._clearArmy(armyId);

    if (!h3Path || h3Path.length === 0 || !currentH3) {
      return;
    }

    const perTurn = Number(cellsPerTurn) > 0 ? Number(cellsPerTurn) : DEFAULT_CELLS_PER_TURN;

    // ── Segmento ACTUAL: posición actual + casillas de este turno ──
    const currentSegmentHexes = [currentH3, ...h3Path.slice(0, perTurn)];
    const currentCoords = currentSegmentHexes.map(hex => cellToLatLng(hex));
    const currentPolyline = L.polyline(currentCoords, ROUTE_STYLE_CURRENT);
    this._routeLayer.addLayer(currentPolyline);

    // ── Segmento FUTURO: desde el final de este turno en adelante ────────
    let futurePolyline = null;
    if (h3Path.length > perTurn) {
      // El segmento futuro arranca donde termina el actual para que haya continuidad visual
      const futureSegmentHexes = h3Path.slice(perTurn - 1);
      const futureCoords = futureSegmentHexes.map(hex => cellToLatLng(hex));
      futurePolyline = L.polyline(futureCoords, ROUTE_STYLE_FUTURE);
      this._routeLayer.addLayer(futurePolyline);
    }

    this._armyPolylines.set(armyId, { current: currentPolyline, future: futurePolyline });

    // ── Flecha en el destino final ────────────────────────────────────────────
    const lastPolyline = futurePolyline || currentPolyline;
    const arrowDecorator = L.polylineDecorator(lastPolyline, {
      patterns: [{
        offset: '100%',
        repeat: 0,
        symbol: L.Symbol.arrowHead({
          pixelSize: 10,
          polygon: false,
          pathOptions: {
            color: '#000000',
            opacity: 0.9,
            weight: 2,
            pane: 'routePane'
          }
        })
      }]
    }).addTo(this._map);
    this._armyArrows.set(armyId, arrowDecorator);

    // ── Marcas de fin de jornada (solo con la velocidad real del ejército) ────
    if (Number(cellsPerTurn) > 0) {
      const markers = [];
      const days = Math.ceil(h3Path.length / perTurn);
      for (let day = 1; day <= days; day++) {
        const idx = Math.min(day * perTurn, h3Path.length) - 1;
        const isLast = day === days;
        const marker = L.marker(cellToLatLng(h3Path[idx]), {
          icon: dayMarkerIcon(day, isLast),
          pane: 'routePane',
          interactive: false,
          keyboard: false,
          title: isLast ? `Llegada en la jornada ${day}` : `Fin de la jornada ${day}`
        });
        this._routeLayer.addLayer(marker);
        markers.push(marker);
      }
      this._armyDayMarkers.set(armyId, markers);
    }

    console.log(
      `[RouteVisualizer] Ejército ${armyId}: ${currentSegmentHexes.length - 1} casillas este turno` +
      (futurePolyline ? `, ${h3Path.length - perTurn} casillas en turnos futuros` : '')
    );
  }

  /**
   * Elimina las líneas de ruta de un ejército específico.
   * @param {number|string} armyId - ID del ejército
   */
  _clearArmy(armyId) {
    const existing = this._armyPolylines.get(armyId);
    if (existing && this._routeLayer) {
      if (existing.current) this._routeLayer.removeLayer(existing.current);
      if (existing.future)  this._routeLayer.removeLayer(existing.future);
      this._armyPolylines.delete(armyId);
    }
    const markers = this._armyDayMarkers.get(armyId);
    if (markers && this._routeLayer) {
      for (const m of markers) this._routeLayer.removeLayer(m);
    }
    this._armyDayMarkers.delete(armyId);
    const arrow = this._armyArrows.get(armyId);
    if (arrow && this._map) {
      this._map.removeLayer(arrow);
      this._armyArrows.delete(armyId);
    }
  }

  /**
   * Elimina la línea de ruta de un ejército específico (API pública).
   * Se usa cuando el ejército cancela su movimiento.
   *
   * @param {number|string} armyId - ID del ejército
   */
  clearArmy(armyId) {
    this._clearArmy(armyId);
  }

  /**
   * Dibuja la ruta recta de un constructor desde su posición actual hasta su destino.
   * Usa gridPathCells para calcular el camino H3 más corto y lo pinta en azul.
   *
   * @param {number|string} workerId   - ID del worker (key único)
   * @param {string}        fromH3     - Índice H3 actual del worker
   * @param {string}        toH3       - Índice H3 destino
   */
  drawWorkerPath(workerId, fromH3, toH3) {
    if (!this._routeLayer) return;

    const key = `worker_${workerId}`;
    this._clearArmy(key);

    if (!fromH3 || !toH3 || fromH3 === toH3) return;

    let path;
    try {
      path = gridPathCells(fromH3, toH3);
    } catch {
      return;
    }
    if (!path || path.length < 2) return;

    const coords = path.map(hex => cellToLatLng(hex));
    const polyline = L.polyline(coords, ROUTE_STYLE_WORKER);
    this._routeLayer.addLayer(polyline);
    this._armyPolylines.set(key, { current: polyline, future: null });

    const arrowDecorator = L.polylineDecorator(polyline, {
      patterns: [{
        offset: '100%',
        repeat: 0,
        symbol: L.Symbol.arrowHead({
          pixelSize: 10,
          polygon: false,
          pathOptions: { color: '#3b82f6', opacity: 0.85, weight: 2, pane: 'routePane' }
        })
      }]
    }).addTo(this._map);
    this._armyArrows.set(key, arrowDecorator);
  }

  /**
   * Elimina la ruta de un constructor específico.
   * @param {number|string} workerId
   */
  clearWorker(workerId) {
    this._clearArmy(`worker_${workerId}`);
  }

  /**
   * Elimina TODAS las líneas de ruta del mapa.
   * Útil antes de un re-fetch completo de rutas.
   */
  clear() {
    if (this._routeLayer) {
      this._routeLayer.clearLayers();
    }
    this._armyPolylines.clear();
    this._armyDayMarkers.clear();
    if (this._map) {
      this._armyArrows.forEach(arrow => this._map.removeLayer(arrow));
    }
    this._armyArrows.clear();
  }
}

// Exportar singleton — una instancia compartida por toda la app
export default new RouteVisualizer();
