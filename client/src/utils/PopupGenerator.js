/**
 * popupGenerator.js
 * Genera el contenido HTML para los popups del mapa
 */
import { cellToLatLng } from 'h3-js';
import { iconSvg } from './icons.js';
import { getRealmColor } from './mapStyles.js';


/** Escapes text that comes from players or the server before it goes into popup HTML */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Popup buttons are plain HTML strings, so they cannot bind listeners themselves, and the
// Content-Security-Policy forbids inline onclick. A button names its action instead
// (data-act + JSON data-args), and one document listener calls it with the button as the
// last argument. Only the actions listed here can be called.
const POPUP_ACTIONS = new Set([
  'closeLeafletPopup', 'armyPopupNavigate',
  'doFleetEmbark', 'doFleetEmbarkChar', 'doFleetEmbarkWorker',
  'doFleetDisembark', 'doFleetDisembarkAt',
  'doFleetDisembarkChar', 'doFleetDisembarkCharAt',
  'doFleetDisembarkWorker', 'doFleetDisembarkWorkerAt',
]);

/** Attributes that make a button run window[action](...args, button) when clicked. */
export function popupAction(action, args = [], stopPropagation = false) {
  return `data-act="${action}" data-args="${escapeHtml(JSON.stringify(args))}"${stopPropagation ? ' data-stop="1"' : ''}`;
}

let popupActionsInstalled = false;
export function installPopupActions() {
  if (popupActionsInstalled) return;
  popupActionsInstalled = true;
  // Capture phase, so data-stop keeps the click from reaching the popup's own handlers,
  // as the old inline event.stopPropagation() did.
  document.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('[data-act]') : null;
    if (!button || !POPUP_ACTIONS.has(button.dataset.act)) return;
    const handler = window[button.dataset.act];
    if (typeof handler !== 'function') return;
    let args;
    try { args = JSON.parse(button.dataset.args || '[]'); } catch { return; }
    if (!Array.isArray(args)) return;
    if (button.dataset.stop) event.stopPropagation();
    handler(...args, button);
  }, true);
}

const fmt = (n) => Number(n || 0).toLocaleString('es-ES', { useGrouping: 'always' });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const CULTURE_NAMES = { romanos: 'romana', cartagineses: 'cartaginesa', iberos: 'íbera', celtas: 'celta' };

/**
 * Genera el contenido HTML del popup de detalles de celda
 * Element ids (colonize-btn-*, upgrade-btn-*, …) are wired up by MapViewer.showCellDetailsPopup.
 * @param {Object} cell - Datos de la celda desde la API
 * @param {Object} config - Configuración del popup
 * @returns {String} HTML content para el popup
 */
export function generateCellPopupContent(cell, config) {
  const {
    playerId,
    playerGold,
    playerHexes,
    playerCapitalH3,
    isColonizing,
    isExiled = false,
    h3_index,
    workerTypes = [],    // array of { id, name, cost } from /api/workers/types
  } = config;
  const canDestroyBridge    = cell.can_destroy_bridge    ?? false;
  const bridgeDestruction   = cell.bridge_destruction    ?? null;
  const canDemolishBuilding = cell.can_demolish_building ?? false;
  const buildingDemolition  = cell.building_demolition   ?? null;

  const isOwn   = !!cell.player_id && cell.player_id === playerId;
  const bld     = cell.fief_building || null;
  const bldDone = bld && !bld.is_under_construction;
  const cons    = bld?.conservation ?? 100;
  const buildingActive = bldDone && cons > 20;

  // ── Head ──
  const kicker = cell.is_capital
    ? (isOwn ? 'Tu capital' : 'Capital del reino')
    : cell.player_id
      ? (cell.division_name && cell.settlement_name ? `Comarca de ${cell.division_name}` : (isOwn ? 'Tu territorio' : 'Territorio ocupado'))
      : 'Territorio libre';
  const title = cell.settlement_name || cell.division_name || (cell.player_id ? 'Fundus sin comarca' : 'Tierra sin dueño');
  const [lat, lng] = cellToLatLng(h3_index);
  const tone = cell.is_capital ? 'is-capital' : isOwn ? 'is-own' : cell.player_id ? 'is-other' : 'is-free';

  let html = `<div class="cip ${tone}">`;
  html += `<header class="cip-head">
    <p class="cip-kicker">${escapeHtml(kicker)}</p>
    <h3 class="cip-title">${escapeHtml(title)}</h3>
    <p class="cip-sub">${escapeHtml(cell.terrain_type || 'Terreno desconocido')} · ${lat.toFixed(3)}, ${lng.toFixed(3)}</p>
  </header>`;

  // ── Facts ──
  html += '<dl class="cip-facts">';
  if (cell.player_name) {
    const swatch = `<span class="cip-swatch" style="background:${escapeHtml(getRealmColor(cell.player_id, playerId, cell.player_color))}"></span>`;
    const owner = cell.owner_main_character_id
      ? `<button type="button" id="char-owner-btn-${h3_index}" data-char-id="${escapeHtml(cell.owner_main_character_id)}" class="cip-link">${swatch}${escapeHtml(cell.player_name)}</button>`
      : `<span class="cip-owner">${swatch}${escapeHtml(cell.player_name)}</span>`;
    html += `<dt>Dueño</dt><dd>${owner}${isOwn ? ' <span class="cip-muted">(tú)</span>' : ''}</dd>`;
    if (cell.player_culture_name && !isOwn) html += `<dt>Pueblo</dt><dd>${escapeHtml(cell.player_culture_name)}</dd>`;
  } else {
    html += '<dt>Dueño</dt><dd class="cip-muted">Nadie lo ha reclamado</dd>';
  }
  if (cell.building_type) html += `<dt>Edificio</dt><dd>${escapeHtml(cell.building_type)}</dd>`;

  if (bld && isOwn) {
    if (bld.is_under_construction) {
      const t = bld.turns_left ?? '?';
      html += `<dt>Obra</dt><dd>${escapeHtml(bld.name || 'Edificio')}, ${t === '?' ? 'en curso' : `faltan ${plural(t, 'día', 'días')}`}</dd>`;
    } else {
      const state = cons === 0 ? 'en ruinas' : `${cons}% de conservación`;
      const cls = cons >= 70 ? 'cip-ok' : cons >= 40 ? 'cip-warn' : 'cip-bad';
      html += `<dt>Edificio</dt><dd>${escapeHtml(bld.name)} · <span class="${cls}">${state}</span></dd>`;
    }
  }
  html += '</dl>';

  // ── Own territory figures ──
  if (cell.territory && isOwn) {
    const cultures = Object.entries(cell.culture || {}).filter(([k]) => CULTURE_NAMES[k]);
    const dom = cultures.reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0]);
    const food = Math.round(parseFloat(cell.territory.food) || 0);
    const happy = cell.territory.happiness || 0;
    html += `<ul class="cip-ledger">
      <li><span>Población</span><strong>${fmt(cell.territory.population)}</strong></li>
      <li><span>Ánimo</span><strong class="${happy < 30 ? 'cip-bad' : ''}">${happy}%</strong></li>
      <li><span>Comida</span><strong class="${food <= 0 ? 'cip-bad' : ''}">${fmt(food)}</strong></li>
      <li><span>Cultura</span><strong>${dom[1] > 0 ? CULTURE_NAMES[dom[0]] : 'sin mayoría'}</strong></li>
    </ul>`;

    if (cell.rebellion && cell.rebellion.total > 0) {
      const pct = Math.min(100, cell.rebellion.total);
      const lvl = pct >= 60 ? 'is-bad' : pct >= 30 ? 'is-warn' : 'is-ok';
      html += `<div class="cip-meter ${lvl}" title="Resistencia en la comarca">
        <span class="cip-meter-label">Rebelión</span>
        <span class="cip-meter-track"><span style="width:${pct}%"></span></span>
        <span class="cip-meter-val">${pct}</span>
      </div>`;
    }
  } else if (cell.player_id && !isOwn) {
    html += '<p class="cip-note">Para ver su población y reservas necesitas espiar este territorio.</p>';
  }

  // ── Comarca potential (own fief outside any comarca) ──
  if (isOwn && cell.comarca_potential) {
    const { count, min_required: min } = cell.comarca_potential;
    const enough = count >= min;
    const pct = Math.min(100, Math.round((count / Math.max(1, min)) * 100));
    const hint = enough
      ? (bld?.is_fortress && buildingActive ? 'Abre los Edictos para proclamarla.' : 'Con una fortaleza terminada aquí podrás proclamarla.')
      : `Faltan ${fmt(min - count)} feudos contiguos sin comarca.`;
    html += `<div class="cip-meter ${enough ? 'is-ok' : 'is-warn'}" title="Feudos propios contiguos y sin comarca, contando este">
      <span class="cip-meter-label">Comarca</span>
      <span class="cip-meter-track"><span style="width:${pct}%"></span></span>
      <span class="cip-meter-val">${fmt(count)}/${fmt(min)}</span>
    </div>
    <p class="cip-note">${hint}</p>`;
  }

  // ── Actions ──
  let actions = '';
  if (isOwn && bldDone && cons < 100) {
    const cost = bld.repair_cost ?? 0;
    actions += `<button type="button" id="repair-btn-${h3_index}" class="cip-btn">Reparar · <span class="cip-gold">${fmt(cost)} de oro</span></button>`;
  }
  if (isOwn && buildingActive && bld.upgrade) {
    const upg = bld.upgrade;
    actions += `<button type="button" id="upgrade-btn-${h3_index}" class="cip-btn" data-upgrade='${escapeHtml(JSON.stringify(upg))}' title="${escapeHtml(`${fmt(upg.gold_cost)} de oro, ${plural(upg.turns, 'día', 'días')} de obra`)}">Ampliar a ${escapeHtml(upg.name)}</button>`;
  }
  if (isOwn && buildingActive && bld.type_name === 'military') {
    actions += `<button type="button" id="recruit-btn-${h3_index}" class="cip-btn">Reclutar tropas</button>`;
  }
  if (isOwn && buildingActive && bld.type_name === 'maritime') {
    actions += `<button type="button" id="new-fleet-btn-${h3_index}" class="cip-btn">Botar una flota</button>`;
  }
  if (isOwn && buildingActive && bld.is_fortress) {
    actions += `<button type="button" id="fueros-btn-${h3_index}" class="cip-btn">Edictos</button>`;
  }

  const hasMarket = isOwn && bldDone && bld.type_name === 'economic' && cons > 20;
  if (hasMarket) {
    actions += `<button type="button" id="open-market-btn-${h3_index}" class="cip-btn">Mercado</button>`;
  }

  // "Fundar capital": first fief, or anywhere while exiled
  const showColonizeButton = !cell.player_id && (isExiled || (!playerCapitalH3 && playerHexes.size === 0));
  if (showColonizeButton) {
    const hasEnoughGold = playerGold >= 100;
    const canColonize = hasEnoughGold && !isColonizing;
    const reason = isColonizing ? 'Fundando…' : !hasEnoughGold ? 'Necesitas 100 de oro' : '';
    const label = isColonizing ? (isExiled ? 'Colonizando…' : 'Fundando…') : (isExiled ? 'Colonizar aquí' : 'Fundar la capital aquí');
    actions += `<button type="button" id="colonize-btn-${h3_index}" class="cip-btn cip-btn--primary" ${canColonize ? '' : 'disabled'} title="${reason}">${label} · 100 de oro</button>`;
  }
  if (actions) html += `<div class="cip-actions">${actions}</div>`;
  if (showColonizeButton && isExiled) {
    html += '<p class="cip-note cip-warn">Estás en el exilio. Coloniza una tierra libre para recuperar tu reino.</p>';
  }

  // ── Worker hire ──
  const canHireWorkers = isOwn && (cell.is_capital || hasMarket) && workerTypes.length > 0;
  if (canHireWorkers) {
    const options = workerTypes.map(t => `<option value="${t.id}">${escapeHtml(t.name)} · ${fmt(t.cost)} de oro</option>`).join('');
    html += `<div class="cip-hire">
      <label class="cip-hire-label" for="worker-type-select-${h3_index}">Contratar trabajador</label>
      <div class="cip-hire-row">
        <select id="worker-type-select-${h3_index}" class="cip-select">${options}</select>
        <button type="button" id="buy-worker-btn-${h3_index}" class="cip-btn">Contratar</button>
      </div>
    </div>`;
  } else if (isOwn && workerTypes.length > 0 && !bld) {
    html += '<p class="cip-note">Con un edificio económico (foro, factoría…) podrás contratar trabajadores aquí.</p>';
  }

  // ── Bridges and demolitions ──
  let danger = '';
  if (cell.terrain_type_id === 15) {
    if (bridgeDestruction) {
      const t = bridgeDestruction.turns_remaining;
      danger += bridgeDestruction.is_own_order
        ? `<p class="cip-status">Estás demoliendo este puente: ${plural(t, 'día', 'días')} para terminar.</p>`
        : `<p class="cip-status cip-bad">Alguien está demoliendo este puente: ${plural(t, 'día', 'días')} para terminar.</p>`;
    } else if (canDestroyBridge) {
      danger += `<button type="button" id="destroy-bridge-btn-${h3_index}" class="cip-btn cip-btn--danger" title="Hace falta un ejército adyacente de al menos 1.000 soldados">Destruir el puente</button>`;
    }
  }
  if (bldDone) {
    if (buildingDemolition) {
      danger += `<p class="cip-status">Derribo en curso: ${plural(buildingDemolition.turns_remaining, 'día', 'días')} para terminar.</p>`;
    } else if (canDemolishBuilding) {
      danger += `<button type="button" id="demolish-building-btn-${h3_index}" class="cip-btn cip-btn--danger" title="Hacen falta al menos 1.000 soldados en el territorio">Demoler el edificio</button>`;
    }
  }
  if (danger) html += `<div class="cip-actions cip-actions--danger">${danger}</div>`;

  html += '<button type="button" class="cip-close" data-act="closeLeafletPopup">Cerrar</button>';
  html += '</div>';
  return html;
}

/**
 * Worker group popup (builders/explorers on a hex). The build button (worker-build-btn-*) and
 * one move button per worker ([data-worker-move]) are wired up by MapViewer.
 * @param {Object} data - { worker_count, worker_type, player_name, terrain_type, workers: [{ id, destination_h3 }] }
 * @param {Object} opts - { h3Index, latlng: [lat, lng], isOwn, canBuildBridge }
 */
export function generateWorkerPopup(data, { h3Index, latlng, isOwn, canBuildBridge }) {
  const n = Number(data.worker_count) || 0;
  const type = escapeHtml(data.worker_type || 'trabajador');
  const what = `${n} ${n === 1 ? type : (type.endsWith('r') ? `${type}es` : `${type}s`)}`;
  let html = `<div class="cip ${isOwn ? 'is-own' : 'is-other'}">
    <header class="cip-head">
      <p class="cip-kicker">${isOwn ? 'Tus trabajadores' : `Trabajadores de ${escapeHtml(data.player_name)}`}</p>
      <h3 class="cip-title">${what}</h3>
      <p class="cip-sub">${escapeHtml(data.terrain_type || 'Terreno desconocido')} · ${latlng[0].toFixed(3)}, ${latlng[1].toFixed(3)}</p>
    </header>`;
  if (isOwn) {
    const build = canBuildBridge
      ? `<button type="button" id="worker-build-btn-${h3Index}" class="cip-btn" title="Los trabajadores se consumen al levantar el puente">Construir un puente</button>`
      : `<button type="button" id="worker-build-btn-${h3Index}" class="cip-btn cip-btn--primary">Construir un edificio</button>`;
    const label = type.charAt(0).toUpperCase() + type.slice(1);
    const rows = (data.workers ?? []).map(w => {
      const moving = !!w.destination_h3;
      const action = moving ? 'Cambiar destino' : 'Mover';
      return `<li class="cip-worker">
        <span class="cip-worker-name">${label} n.º ${escapeHtml(w.id)}</span>
        <span class="cip-worker-state ${moving ? 'cip-warn' : 'cip-muted'}">${moving ? 'En camino' : 'Parado'}</span>
        <button type="button" class="cip-btn cip-btn--small" data-worker-move="${escapeHtml(w.id)}"
          aria-label="${action}: ${label.toLowerCase()} n.º ${escapeHtml(w.id)}">${action}</button>
      </li>`;
    }).join('');
    html += `<ul class="cip-workers">${rows}</ul>
    <div class="cip-actions">${build}</div>`;
    if (canBuildBridge) html += '<p class="cip-note">Al construir el puente, los trabajadores de este grupo se consumen.</p>';
  }
  html += '</div>';
  return html;
}

/**
 * Genera el contenido HTML del popup de detalles de ejército
 * @param {Object} armyData - Datos del ejército desde la API
 * @param {Object} config - Configuración del popup
 * @returns {String} HTML content para el popup
 */
// Inyectar animación de fade una sola vez (sin tocar CSS global)
function _ensureFadeAnimation() {
  if (!document.getElementById('army-popup-fade-style')) {
    const s = document.createElement('style');
    s.id = 'army-popup-fade-style';
    s.textContent = '@keyframes _armyFadeIn{from{opacity:0;transform:translateX(6px)}to{opacity:1;transform:none}}';
    document.head.appendChild(s);
  }
}

const SUPPLY_HELP = 'Un ejército tiene suministro si está a 3 casillas o menos de tu capital, de un cuartel o fortaleza con comida o de los feudos unidos a ellos (también los de tus aliados). El mar y los ríos sin puente cortan el camino.';

export function generateArmyPopup(armyData, config) {
  const {
    currentPlayerId,
    h3_index,
    coord_x,
    coord_y,
    hexOwnerId = null,
    currentIndex = 0,          // índice del ejército actualmente visible
    attackingArmyId = null,    // army_id del ejército propio en el mismo hex (para atacar)
    characterAtHex = null,     // personaje propio sin ejército en este hex (para asignar)
    totalItems = null,         // total combinado de ejércitos + personajes en el hex
    globalIndex = null,        // índice global en la lista combinada
    currentTurn = 0            // turno actual del mundo
  } = config;

  _ensureFadeAnimation();
  const total = armyData.armies?.length ?? 0;
  // Si hay items combinados (ejércitos + personajes), usar esos para la nav bar
  const navTotal = totalItems ?? total;
  const navIndex = globalIndex ?? currentIndex;

  let popupContent = '<div class="army-inspector">';

  // ── Barra de navegación (solo si hay varios items) ──────────────────────
  if (navTotal > 1) {
    const btnStyle = 'background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.15);color:#e2e8f0;border-radius:6px;padding:4px 12px;font-size:0.85rem;line-height:1;cursor:pointer;transition:background 0.15s;';
    const btnDisStyle = btnStyle + 'opacity:0.25;cursor:not-allowed;';
    const prevDis = navIndex === 0;
    const nextDis = navIndex === navTotal - 1;
    popupContent += `<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 10px;background:rgba(0,0,0,0.35);border-bottom:1px solid rgba(255,255,255,0.08);margin-bottom:6px;gap:8px;">`;
    popupContent += `<button ${popupAction('armyPopupNavigate', [-1], true)} ${prevDis ? 'disabled' : ''} style="${prevDis ? btnDisStyle : btnStyle}">◀</button>`;
    popupContent += `<span style="font-family:'Alegreya Sans', 'Segoe UI', sans-serif;font-size:0.7rem;color:#94a3b8;letter-spacing:0.08em;text-transform:uppercase;flex:1;text-align:center;">${navIndex + 1} <span style="color:#475569;">de</span> ${navTotal}</span>`;
    popupContent += `<button ${popupAction('armyPopupNavigate', [1], true)} ${nextDis ? 'disabled' : ''} style="${nextDis ? btnDisStyle : btnStyle}">▶</button>`;
    popupContent += `</div>`;
  }

  // ── Contenido del ejército actual ───────────────────────────────────────
  if (total > 0) {
    const army = armyData.armies[currentIndex];
    const isOwnArmy = army.player_id === currentPlayerId;
    // Conquer is blocked if ANY enemy army shares the hex
    const hasEnemiesInHex = armyData.armies.some(a => a.player_id !== currentPlayerId);
    const armyClass = isOwnArmy ? 'army-own' : 'army-enemy';

    // Wrapper con animación fade-slide
    popupContent += `<div style="animation:_armyFadeIn 0.18s ease;">`;

    // HEADER
    popupContent += `<div class="army-header ${armyClass}">`;
    popupContent += `<h3 class="army-title">${isOwnArmy ? '🛡️ ' : '⚔️ '}${escapeHtml(army.name || 'Ejército sin nombre')}</h3>`;
    popupContent += `<p class="army-owner" style="border-bottom:2px solid ${escapeHtml(army.player_id ? getRealmColor(army.player_id, currentPlayerId, army.player_color) : '#e07a63')}">👤 ${escapeHtml(army.player_name ?? 'Rebeldes')}</p>`;
    popupContent += `</div>`;

    // LOCATION
    popupContent += '<div class="army-info-box">';
    const [_lat, _lng] = cellToLatLng(h3_index);
    popupContent += `<p class="army-location">📍 ${_lat.toFixed(3)}, ${_lng.toFixed(3)}</p>`;
    popupContent += '</div>';

    if (isOwnArmy) {
      if (army.supply && !army.supply.supplied) {
        popupContent += `<p class="army-supply-warning" style="margin:6px 0 0;font-size:0.78rem;color:#e07a63;" title="${escapeHtml(SUPPLY_HELP)}">⚠️ Sin suministro: lucharía con la mitad de ataque y defensa</p>`;
      }
      // ── TROOPS ──────────────────────────────────────────────────────────
      if ((army.units && army.units.length > 0) || army.commander) {
        popupContent += '<div class="army-troops-section">';
        popupContent += '<p class="army-section-title">⚔️ Composición de Tropas</p>';
        popupContent += '<div class="army-troops-list">';

        // Comandante como primera fila
        if (army.commander) {
          const c = army.commander;
          const guardFill = Math.round((c.personal_guard / 25) * 100);
          const guardColor = guardFill < 30 ? '#e07a63' : guardFill < 70 ? '#ffd93d' : '#b8863b';
          popupContent += `<div class="army-troop-item army-troop-commander">`;
          popupContent += `<span class="troop-icon">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="14" height="14" fill="#b8863b">
              <circle cx="12" cy="7" r="4"/>
              <path d="M12 13c-5 0-8 2.5-8 4v1h16v-1c0-1.5-3-4-8-4z"/>
            </svg>
          </span>`;
          popupContent += `<button id="char-army-btn-${army.army_id}" data-char-id="${escapeHtml(c.id)}" class="popup-char-link" style="flex:1;text-align:left;" title="Ver ficha del personaje">${escapeHtml(c.full_title || c.name)}</button>`;
          // Bonus and guard only for own commanders (the server hides them for enemies)
          if (c.combat_buff_pct != null) {
            popupContent += `<span class="troop-quantity" style="color:#b8863b;font-size:0.72rem;" title="Bono de combate al ejército">⚔️+${c.combat_buff_pct}%</span>`;
          }
          if (c.personal_guard != null) {
            popupContent += `<div class="guard-bar-mini" title="Guardia ${c.personal_guard}/25">
            <div style="width:${guardFill}%;background:${guardColor};height:100%;border-radius:2px;"></div>
          </div>`;
          }
          popupContent += `</div>`;
        }

        if (army.units) {
          army.units.forEach(unit => {
            const unitIcon = getUnitIcon(unit.unit_class);
            popupContent += `<div class="army-troop-item">`;
            popupContent += `<span class="troop-icon">${unitIcon}</span>`;
            popupContent += `<span class="troop-name">${escapeHtml(unit.unit_name)}:</span>`;
            popupContent += `<span class="troop-quantity">${fmt(unit.quantity)}</span>`;
            popupContent += `</div>`;
          });
          const totalTroops = army.total_count || army.units.reduce((sum, u) => sum + u.quantity, 0);
          popupContent += `<div class="army-troop-total"><strong>Total:</strong> <span class="total-count">${totalTroops} soldados</span></div>`;
        }

        popupContent += '</div></div>';
      }

      // ── LOGISTICS ───────────────────────────────────────────────────────
      const food = Math.round(Number(army.food_provisions) || 0);
      const gold = fmt(Math.round(Number(army.gold_provisions) || 0));
      const woodValue = Number(army.wood_provisions) || 0;
      popupContent += '<div class="army-logistics-compact">';
      popupContent += `<span class="resource-compact">🌾 ${fmt(food)}</span>`;
      popupContent += `<span class="resource-compact">💰 ${gold}</span>`;
      if (woodValue > 0) popupContent += `<span class="resource-compact">🌲 ${Math.round(woodValue)}</span>`;
      popupContent += '</div>';

      // ── STATUS ───────────────────────────────────────────────────────────
      const minStamina = army.min_stamina !== undefined ? army.min_stamina : (army.rest_level || 100);
      const staminaPercentage = Math.max(0, Math.min(100, minStamina));
      const staminaColor = staminaPercentage < 30 ? '#e07a63' : (staminaPercentage < 60 ? '#ffd93d' : '#4f8f7f');
      const staminaLabel = (staminaPercentage <= 0 || army.has_force_rest) ? 'Exhausto' : (staminaPercentage < 30 ? 'Agotado' : (staminaPercentage < 60 ? 'Cansado' : 'Descansado'));
      const hasForceRest = army.has_force_rest || false;
      const isRecovering = army.recovering && Number(army.recovering) > 0;
      const isMoving = army.destination && army.destination !== null;

      popupContent += '<div class="army-status-compact">';
      popupContent += '<div class="stamina-inline">';
      popupContent += `<span class="stamina-label">💪 ${staminaLabel}</span>`;
      popupContent += '<div class="rest-bar-thin">';
      popupContent += `<div class="rest-bar-fill-thin" style="width:${staminaPercentage}%;background-color:${staminaColor}"></div>`;
      popupContent += '</div>';
      popupContent += `<span class="stamina-value">${Math.round(staminaPercentage)}%</span>`;
      popupContent += '</div>';
      if (hasForceRest) {
        const exhaustedCount = army.exhausted_units || 0;
        popupContent += `<p class="force-rest-warning">⛔ DESCANSO FORZADO (${exhaustedCount} unidad${exhaustedCount !== 1 ? 'es' : ''})</p>`;
      }
      const isGarrison = army.is_garrison === true;
      if (isGarrison) popupContent += `<p class="status-text">🏰 Guarnición</p>`;
      else if (isRecovering) popupContent += `<p class="status-text">🛌 Recuperando (${Number(army.recovering)}⏳)</p>`;
      else if (isMoving) popupContent += `<p class="status-text">🏃 → ${escapeHtml(army.destination)}</p>`;
      else popupContent += `<p class="status-text">📍 Estacionado</p>`;
      // Conquest cooldown: only blocks conquering fiefs owned by another player
      const cooldownTurns = Number(army.conquer_cooldown_turns) || 0;
      const cooldownText = cooldownTurns > 0
        ? `Tus tropas están recuperándose de la batalla, necesitan ${cooldownTurns} turno${cooldownTurns !== 1 ? 's' : ''} más`
        : '';
      if (cooldownTurns > 0 && !isGarrison) popupContent += `<p class="status-text">${cooldownText}</p>`;
      popupContent += '</div>';

      // ── CAPTIVES ─────────────────────────────────────────────────────────
      if (army.captives && army.captives.length > 0) {
        popupContent += '<div class="army-troops-section" style="margin-top:6px;">';
        popupContent += '<p class="army-section-title">⛓️ Cautivos</p>';
        popupContent += '<div class="army-troops-list">';
        for (const cap of army.captives) {
          popupContent += `<div class="army-troop-item">`;
          popupContent += `<span class="troop-icon">⛓️</span>`;
          popupContent += `<span class="troop-name" style="flex:1;">${escapeHtml(cap.name)}</span>`;
          popupContent += `<span class="troop-quantity" style="color:#9b8f7d;font-size:0.7rem;margin-right:4px;">${escapeHtml(cap.player_name)}</span>`;
          if (isOwnArmy && cap.age >= 16) {
            popupContent += `<button id="captive-execute-${cap.id}" style="background:#6b2a20;border:none;color:#fca5a5;border-radius:3px;padding:1px 5px;font-size:0.7rem;cursor:pointer;" title="Ejecutar">☠️</button>`;
          }
          popupContent += `</div>`;
        }
        popupContent += '</div></div>';
      }

      // ── ACTIONS (own army only) ──────────────────────────────────────────
      popupContent += '<div class="army-actions-compact">';
      popupContent += `<button id="army-details-${army.army_id}" class="army-action-icon" title="Ver detalles" aria-label="Ver detalles">${iconSvg('details')}</button>`;

      // Recruit into this army: only standing on an own fief (the detail window explains
      // the remaining rules: capital or military building, fief not under occupation)
      const canRecruitHere = hexOwnerId !== null && hexOwnerId === currentPlayerId && !isMoving;
      const recruitTitle = canRecruitHere
        ? 'Reclutar tropas para este ejército'
        : (isMoving ? 'No se puede reclutar mientras el ejército se mueve' : 'Solo se puede reclutar en un territorio propio');
      const recruitButton = `<button id="army-recruit-${army.army_id}" class="army-action-icon${canRecruitHere ? '' : ' army-action-disabled'}" ${canRecruitHere ? '' : 'disabled'} title="${recruitTitle}" aria-label="${recruitTitle}">${iconSvg('troops')}</button>`;

      if (!isGarrison) {
        const canMove = !isRecovering && !hasForceRest;
        const moveClass = canMove ? 'army-action-icon' : 'army-action-icon army-action-disabled';
        let moveTitle = 'Mover';
        if (hasForceRest) moveTitle = '⛔ Unidades agotadas - Descanso forzado';
        else if (isRecovering) moveTitle = `Recuperándose: ${army.recovering} turno${Number(army.recovering) !== 1 ? 's' : ''}`;
        popupContent += `<button id="army-move-${army.army_id}" class="${moveClass}" ${!canMove ? 'disabled' : ''} title="${moveTitle}" aria-label="${moveTitle}">${iconSvg('move')}</button>`;

        const canStop = isMoving;
        const stopClass = canStop ? 'army-action-icon' : 'army-action-icon army-action-disabled';
        popupContent += `<button id="army-stop-${army.army_id}" class="${stopClass}" ${!canStop ? 'disabled' : ''} title="Detener" aria-label="Detener">${iconSvg('stop')}</button>`;

        const hexOfOtherPlayer = hexOwnerId !== null && hexOwnerId !== currentPlayerId;
        const onCooldown = hexOfOtherPlayer && cooldownTurns > 0;
        const conquerBlocked = hasEnemiesInHex || onCooldown;
        const conquerClass = conquerBlocked ? 'army-action-icon army-action-disabled' : 'army-action-icon army-action-conquer';
        const conquerTitle = hasEnemiesInHex
          ? 'Hay ejércitos enemigos en el territorio. Derrótalos primero'
          : (onCooldown ? `En recuperación: faltan ${cooldownTurns} turno${cooldownTurns !== 1 ? 's' : ''}` : 'Conquistar territorio');
        popupContent += `<button id="army-conquer-${army.army_id}" class="${conquerClass}" ${conquerBlocked ? 'disabled' : ''} title="${conquerTitle}" aria-label="${conquerTitle}">${iconSvg('attack')}</button>`;
        popupContent += `<button id="army-split-${army.army_id}" class="army-action-icon" title="Separar" aria-label="Separar">${iconSvg('split')}</button>`;
      }

      const canMerge = total > 1;
      const mergeClass = canMerge ? 'army-action-icon' : 'army-action-icon army-action-disabled';
      const mergeTitle = isGarrison ? (canMerge ? 'Transferir tropas con ejército co-ubicado' : 'No hay ejércitos en esta casilla') : 'Unir';
      popupContent += `<button id="army-merge-${army.army_id}" class="${mergeClass}" ${!canMerge ? 'disabled' : ''} title="${mergeTitle}" aria-label="${mergeTitle}">${iconSvg('merge')}</button>`;

      popupContent += recruitButton;
      popupContent += `<button id="army-supply-${army.army_id}" class="army-action-icon" title="Abastecer" aria-label="Abastecer">${iconSvg('supply')}</button>`;

      // Botón comandante: si ya tiene → retirar; si no y hay personaje en hex → asignar
      if (army.commander) {
        popupContent += `<button id="army-commander-${army.army_id}" class="army-action-icon" title="Retirar comandante" aria-label="Retirar comandante">${iconSvg('leave')}</button>`;
      } else {
        const canAssign = !!characterAtHex;
        const cmdClass = canAssign ? 'army-action-icon' : 'army-action-icon army-action-disabled';
        const cmdTitle = canAssign
          ? `Asignar ${escapeHtml(characterAtHex.name)} como comandante`
          : 'No hay personaje disponible en este territorio';
        popupContent += `<button id="army-commander-${army.army_id}" class="${cmdClass}" ${!canAssign ? 'disabled' : ''} title="${cmdTitle}" aria-label="${cmdTitle}">${iconSvg('commander')}</button>`;
      }

      popupContent += '</div>';
    } else {
      // ── ENEMY ARMY: classified intelligence ─────────────────────────────
      const isMoving = army.destination && army.destination !== null;
      popupContent += `<div style="margin:10px 0;padding:10px 12px;background:rgba(180,0,0,0.12);border:1px solid rgba(220,50,50,0.3);border-radius:6px;">`;
      popupContent += `<p style="margin:0 0 7px;font-size:0.78rem;color:#e57373;font-weight:600;letter-spacing:0.5px;">🔒 INTELIGENCIA CLASIFICADA</p>`;
      popupContent += `<div style="display:grid;gap:4px;font-size:0.8rem;color:#9b8f7d;">`;
      popupContent += `<div>⚔️ Composición: <span style="color:#8a7e6c;font-style:italic;">???</span></div>`;
      popupContent += `<div>💪 Estado físico: <span style="color:#8a7e6c;font-style:italic;">???</span></div>`;
      popupContent += `<div>🌾 Suministros: <span style="color:#8a7e6c;font-style:italic;">???</span></div>`;
      popupContent += `</div>`;
      if (isMoving) popupContent += `<p style="margin:7px 0 0;font-size:0.78rem;color:#e07a63;">🏃 En movimiento</p>`;
      popupContent += `</div>`;

      // ── ACCIONES SOBRE EJÉRCITO ENEMIGO ───────────────────────────────────
      popupContent += `<div class="army-actions-compact" style="margin-top:8px;display:flex;gap:6px;align-items:center;">`;
      popupContent += `<button id="army-details-${army.army_id}" class="army-action-icon" title="Ver detalles" aria-label="Ver detalles">${iconSvg('details')}</button>`;

      // Botón ATACAR
      const attackEnabled = attackingArmyId !== null;
      const ownHere = attackEnabled ? armyData.armies.find(a => a.army_id === attackingArmyId) : null;
      const ownUnsupplied = !!(ownHere?.supply && !ownHere.supply.supplied);
      const attackTitle = attackEnabled
        ? (ownUnsupplied
            ? 'Atacar con tu ejército. Sin suministro: lucharía con la mitad de ataque y defensa'
            : 'Atacar con tu ejército (mismo hexágono)')
        : 'Necesitas un ejército propio en el mismo hexágono';
      const attackClass = attackEnabled
        ? 'army-action-icon army-action-conquer'
        : 'army-action-icon army-action-disabled';
      popupContent += `<button id="army-attack-${army.army_id}" class="${attackClass}" ${!attackEnabled ? 'disabled' : ''} data-attacking-army="${attackingArmyId ?? ''}" title="${attackTitle}" aria-label="${attackTitle}">${iconSvg('attack')}</button>`;

      // Botón RECONOCIMIENTO CO-UBICADO
      const alreadyScouted = army.last_colocated_scout_turn != null && army.last_colocated_scout_turn === currentTurn;
      const colocatedEnabled = attackingArmyId !== null && !alreadyScouted;
      const colocatedTitle = !attackingArmyId
        ? 'Necesitas un ejército propio en el mismo hexágono'
        : alreadyScouted
          ? 'Ya has realizado un reconocimiento este turno'
          : 'Reconocer ejército enemigo';
      const colocatedClass = colocatedEnabled
        ? 'army-action-icon army-action-scout'
        : 'army-action-icon army-action-disabled';
      popupContent += `<button id="army-colocated-scout-${army.army_id}" class="${colocatedClass}" ${!colocatedEnabled ? 'disabled' : ''} data-attacking-army="${attackingArmyId ?? ''}" title="${colocatedTitle}" aria-label="${colocatedTitle}">${iconSvg('scout')}</button>`;

      popupContent += `<span style="font-size:0.72rem;color:#8a7e6c;margin-left:4px;">${attackEnabled ? attackTitle : colocatedEnabled ? colocatedTitle : 'Sin acciones disponibles'}</span>`;
      popupContent += `</div>`;
    }

    popupContent += '</div>'; // cierre wrapper fade

  } else {
    popupContent += '<p class="army-empty">⚠️ No se encontraron ejércitos en esta ubicación</p>';
  }

  popupContent += `<button class="btn-popup btn-close-popup" data-act="closeLeafletPopup" style="margin:6px 10px 4px;">✖ Cerrar</button>`;

  popupContent += '</div>';

  return popupContent;
}

/**
 * Helper function to get appropriate icon for unit type
 * @param {string} unitName - Name of the unit type
 * @returns {string} Emoji icon
 */
function getUnitIcon(unitClass) {
  switch (unitClass) {
    case 'INFANTRY_1':
    case 'INFANTRY_2':     return '🛡';
    case 'INFANTRY_ELITE': return '⭐';
    case 'ARCHER_1':
    case 'ARCHER_2':       return '🏹';
    case 'CAVALRY_1':
    case 'CAVALRY_2':      return '🐎';
    case 'SIEGE':          return '🪨';
    default:               return '⚔️';
  }
}
