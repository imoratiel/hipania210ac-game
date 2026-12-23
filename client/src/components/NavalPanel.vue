<template>
  <div class="nvl">

    <dl class="nvl-ledger">
      <div class="nvl-ledger-item">
        <dt>Flotas</dt>
        <dd class="nvl-ledger-value" :class="{ 'nvl-at-limit': fleetCount >= fleetLimit }">{{ fleetCount }} <small>de {{ fleetLimit }}</small></dd>
        <dd class="nvl-ledger-note">{{ fleetCount >= fleetLimit ? 'Necesitas más territorios para crear otra' : 'Puedes crear más desde un puerto' }}</dd>
      </div>
      <div class="nvl-ledger-item">
        <dt>Barcos</dt>
        <dd class="nvl-ledger-value">{{ formatNumber(totalShips) }}</dd>
      </div>
      <div class="nvl-ledger-item">
        <dt>Capacidad de transporte</dt>
        <dd class="nvl-ledger-value">{{ formatNumber(totalCapacity) }}</dd>
        <dd class="nvl-ledger-note">soldados que pueden embarcar</dd>
      </div>
    </dl>

    <p v-if="loading" class="nvl-empty">Buscando tus flotas en los puertos…</p>

    <p v-else-if="fleets.length === 0" class="nvl-empty">
      No tienes flotas. Construye un puerto en un territorio de costa y crea la flota desde la ficha de esa casilla.
    </p>

    <ul v-else class="nvl-fleets">
      <li v-for="fleet in fleets" :key="fleet.army_id" class="nvl-fleet" :class="{ open: expandedFleet === fleet.army_id }">
        <button type="button" class="nvl-fleet-head" :aria-expanded="expandedFleet === fleet.army_id" @click="toggleFleet(fleet.army_id)">
          <span class="nvl-fleet-icon" v-html="iconSvg('fleet', 22)"></span>
          <span class="nvl-fleet-id">
            <span class="nvl-fleet-name">{{ fleet.name }}</span>
            <span class="nvl-fleet-pos">{{ formatCell(fleet.h3_index) }}</span>
          </span>
          <span class="nvl-fleet-stat"><strong>{{ formatNumber(fleet.total_ships) }}</strong> {{ fleet.total_ships === 1 ? 'barco' : 'barcos' }}</span>
          <span class="nvl-fleet-stat"><strong>{{ formatNumber(fleet.total_capacity) }}</strong> de capacidad</span>
          <span class="nvl-chevron" v-html="iconSvg('chevron', 16)"></span>
        </button>

        <div v-if="expandedFleet === fleet.army_id" class="nvl-fleet-body">
          <p v-if="loadingDetail" class="nvl-empty">Pasando revista a la flota…</p>
          <template v-else-if="fleetDetail">
            <div class="nvl-cols">
              <div class="nvl-col">
                <!-- Ships -->
                <section class="nvl-section">
                  <h4>Barcos</h4>
                  <ul v-if="fleetDetail.ships && fleetDetail.ships.length > 0" class="nvl-rows">
                    <li v-for="sh in fleetDetail.ships" :key="sh.id" class="nvl-row">
                      <span class="nvl-row-name">{{ sh.name }}</span>
                      <span class="nvl-tag" :class="sh.category === 'transport' ? 'nvl-tag-transport' : 'nvl-tag-war'">{{ sh.category === 'transport' ? 'Transporte' : 'Guerra' }}</span>
                      <span class="nvl-row-num">{{ formatNumber(sh.quantity) }}</span>
                    </li>
                  </ul>
                  <p v-else class="nvl-note">Esta flota no tiene barcos. Recluta alguno con el formulario de la derecha.</p>
                </section>

                <!-- Cargo -->
                <section v-if="fleetDetail.cargo" class="nvl-section">
                  <h4>Carga</h4>
                  <div class="nvl-cargo">
                    <div class="nvl-cargo-bar"><span :style="{ width: cargoPct(fleetDetail.cargo) + '%' }"></span></div>
                    <span class="nvl-cargo-text"><strong>{{ formatNumber(fleetDetail.cargo.used_capacity) }}</strong> de {{ formatNumber(fleetDetail.cargo.max_capacity) }} soldados</span>
                  </div>
                  <ul v-if="fleetDetail.cargo.embarked_armies.length > 0" class="nvl-rows">
                    <li v-for="a in fleetDetail.cargo.embarked_armies" :key="a.army_id" class="nvl-row">
                      <span class="nvl-row-name nvl-army">{{ a.name }}</span>
                      <span class="nvl-row-num">{{ formatNumber(a.troop_count) }}</span>
                      <button type="button" class="nvl-btn" :disabled="isActing" @click="doDisembark(a.army_id)">Desembarcar</button>
                    </li>
                  </ul>
                  <p v-else class="nvl-note">No lleva tropas a bordo.</p>
                </section>

                <!-- Embark -->
                <section v-if="fleetDetail.cargo && fleetDetail.cargo.max_capacity > 0" class="nvl-section">
                  <h4>Embarcar ejércitos</h4>
                  <p v-if="loadingEmbarkable" class="nvl-note">Buscando ejércitos en el puerto…</p>
                  <p v-else-if="embarkableArmies.length === 0" class="nvl-note">No hay ejércitos tuyos en esta casilla.</p>
                  <ul v-else class="nvl-rows">
                    <li v-for="a in embarkableArmies" :key="a.army_id" class="nvl-row">
                      <span class="nvl-row-name nvl-army">{{ a.name }}</span>
                      <span class="nvl-row-num" :class="{ 'nvl-no-room': freeRoom(fleetDetail.cargo) < a.troop_count }"
                        :title="freeRoom(fleetDetail.cargo) < a.troop_count ? `Solo caben ${freeRoom(fleetDetail.cargo)} soldados` : ''">{{ formatNumber(a.troop_count) }}</span>
                      <button type="button" class="nvl-btn"
                        :disabled="isActing || freeRoom(fleetDetail.cargo) < a.troop_count"
                        @click="doEmbark(fleet.army_id, a.army_id)">Embarcar</button>
                    </li>
                  </ul>
                </section>
              </div>

              <!-- Recruit -->
              <section class="nvl-col nvl-section">
                <h4>Reclutar barcos</h4>
                <p v-if="shipTypes.length === 0" class="nvl-note">Consultando los astilleros…</p>
                <div v-else class="nvl-recruit">
                  <article v-for="st in shipTypes" :key="st.id" class="nvl-ship" :class="{ 'nvl-poor': playerGold < st.gold_cost }">
                    <header class="nvl-ship-head">
                      <span class="nvl-ship-name">{{ st.name }}</span>
                      <span class="nvl-tag" :class="st.category === 'transport' ? 'nvl-tag-transport' : 'nvl-tag-war'">{{ st.category === 'transport' ? 'Transporte' : 'Guerra' }}</span>
                    </header>
                    <p v-if="st.description" class="nvl-ship-desc">{{ st.description }}</p>
                    <dl class="nvl-ship-stats">
                      <template v-if="st.category === 'transport'">
                        <div><dt>Capacidad</dt><dd>{{ formatNumber(st.transport_capacity) }}</dd></div>
                      </template>
                      <template v-else>
                        <div><dt>Ataque</dt><dd>{{ st.attack }}</dd></div>
                        <div><dt>Defensa</dt><dd>{{ st.defense }}</dd></div>
                      </template>
                      <div><dt>Velocidad</dt><dd>{{ st.speed }} <small>casillas/día</small></dd></div>
                      <div><dt>Coste</dt><dd class="nvl-gold">{{ formatNumber(st.gold_cost) }}</dd></div>
                    </dl>
                    <div class="nvl-ship-buy">
                      <label class="nvl-sr" :for="`qty-${fleet.army_id}-${st.id}`">Cantidad de {{ st.name }}</label>
                      <input :id="`qty-${fleet.army_id}-${st.id}`" v-model.number="recruitQty[st.id]" type="number" min="1" max="99" class="nvl-qty" />
                      <button type="button" class="nvl-btn nvl-btn-primary"
                        :disabled="isActing || playerGold < st.gold_cost * (recruitQty[st.id] || 1)"
                        @click="doRecruitShips(fleet.army_id, st)">
                        Reclutar por <span class="nvl-gold-on">{{ formatNumber(st.gold_cost * (recruitQty[st.id] || 1)) }}</span>
                      </button>
                    </div>
                  </article>
                </div>
              </section>
            </div>
          </template>
        </div>
      </li>
    </ul>

    <p v-if="!loading && fleets.length > 0 && fleetCount < fleetLimit" class="nvl-hint">
      Para crear otra flota, abre la ficha de una casilla con puerto y pulsa «Nueva flota».
    </p>

  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { iconSvg } from '../utils/icons.js';
import { cellToLatLng } from 'h3-js';
import {
  getFleets, getFleetDetail, getNavalCapacity, getShipTypes,
  getEmbarkableArmies, recruitShips, embarkArmy, disembarkArmy,
} from '../services/mapApi.js';

const props = defineProps({
  playerGold: { type: Number, default: 0 },
  playerCultureId: { type: Number, default: null },
  preselectedFleetId: { type: Number, default: null },
});

const emit = defineEmits(['gold-updated', 'refresh', 'toast']);

// ── state ──────────────────────────────────────────────────────
const loading        = ref(true);
const loadingDetail  = ref(false);
const loadingEmbarkable = ref(false);
const isActing       = ref(false);

const fleets         = ref([]);
const fleetCount     = ref(0);
const fleetLimit     = ref(1);
const shipTypes      = ref([]);
const fleetDetail    = ref(null);
const embarkableArmies = ref([]);
const expandedFleet  = ref(null);
const recruitQty     = ref({});

// ── init ───────────────────────────────────────────────────────
onMounted(async () => {
  await Promise.all([loadFleets(), loadCapacity(), loadShipTypes()]);
  if (props.preselectedFleetId) {
    await toggleFleet(props.preselectedFleetId);
  }
});

async function loadFleets(silent = false) {
  if (!silent) loading.value = true;
  try {
    const data = await getFleets();
    fleets.value = data.fleets || [];
  } catch (e) {
    console.error('Error cargando flotas:', e);
  } finally {
    if (!silent) loading.value = false;
  }
}

async function loadCapacity() {
  try {
    const data = await getNavalCapacity();
    fleetCount.value = data.fleet_count;
    fleetLimit.value = data.fleet_limit;
  } catch (e) { /* silent */ }
}

async function loadShipTypes() {
  try {
    const data = await getShipTypes();
    shipTypes.value = data.ship_types || [];
    // init recruit qty
    for (const st of shipTypes.value) {
      recruitQty.value[st.id] = 1;
    }
  } catch (e) { /* silent */ }
}

async function toggleFleet(fleet_id) {
  if (expandedFleet.value === fleet_id) {
    expandedFleet.value = null;
    fleetDetail.value   = null;
    embarkableArmies.value = [];
    return;
  }
  expandedFleet.value = fleet_id;
  fleetDetail.value   = null;
  embarkableArmies.value = [];

  loadingDetail.value = true;
  try {
    const data = await getFleetDetail(fleet_id);
    fleetDetail.value = data.fleet;
    // also fetch embarkable
    await loadEmbarkable(fleet_id);
  } catch (e) {
    console.error('Error cargando detalle flota:', e);
  } finally {
    loadingDetail.value = false;
  }
}

async function loadEmbarkable(fleet_id) {
  loadingEmbarkable.value = true;
  try {
    const data = await getEmbarkableArmies(fleet_id);
    embarkableArmies.value = data.armies || [];
  } catch (e) { /* silent */ }
  finally { loadingEmbarkable.value = false; }
}

// ── actions ────────────────────────────────────────────────────

async function doRecruitShips(fleet_id, shipType) {
  const qty = recruitQty.value[shipType.id] || 1;
  isActing.value = true;
  try {
    await recruitShips(fleet_id, shipType.id, qty);
    emit('gold-updated', -(shipType.gold_cost * qty));
    // refresh detail without hiding the expanded card (silent fleet reload)
    const [detailData] = await Promise.all([
      getFleetDetail(fleet_id),
      loadFleets(true),
      loadCapacity(),
    ]);
    fleetDetail.value = detailData.fleet;
  } catch (e) {
    emit('toast', e.response?.data?.message || 'No se pudieron reclutar los barcos.', 'error');
  } finally {
    isActing.value = false;
  }
}

async function doEmbark(fleet_id, army_id) {
  isActing.value = true;
  try {
    await embarkArmy(fleet_id, army_id);
    const data = await getFleetDetail(fleet_id);
    fleetDetail.value = data.fleet;
    await loadEmbarkable(fleet_id);
    emit('refresh');
  } catch (e) {
    emit('toast', e.response?.data?.message || 'No se pudo embarcar el ejército.', 'error');
  } finally {
    isActing.value = false;
  }
}

async function doDisembark(army_id) {
  isActing.value = true;
  try {
    await disembarkArmy(army_id);
    const data = await getFleetDetail(expandedFleet.value);
    fleetDetail.value = data.fleet;
    await loadEmbarkable(expandedFleet.value);
    emit('refresh');
  } catch (e) {
    emit('toast', e.response?.data?.message || 'No se pudo desembarcar el ejército.', 'error');
  } finally {
    isActing.value = false;
  }
}

function formatNumber(n) {
  if (n === null || n === undefined) return '0';
  return Number(n).toLocaleString('es-ES', { useGrouping: 'always' });
}

function formatCell(cell) {
  try {
    const [lat, lng] = cellToLatLng(cell);
    return `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(2)}° ${lng >= 0 ? 'E' : 'O'}`;
  } catch { return ''; }
}

const freeRoom = (cargo) => Math.max(0, (cargo?.max_capacity ?? 0) - (cargo?.used_capacity ?? 0));
const cargoPct = (cargo) => cargo?.max_capacity ? Math.min(100, Math.round(cargo.used_capacity / cargo.max_capacity * 100)) : 0;

const totalShips    = computed(() => fleets.value.reduce((s, f) => s + (Number(f.total_ships) || 0), 0));
const totalCapacity = computed(() => fleets.value.reduce((s, f) => s + (Number(f.total_capacity) || 0), 0));
</script>

<style scoped>
.nvl {
  display: flex;
  flex-direction: column;
  gap: 20px;
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  font-family: var(--font-text);
  color: var(--bone);
}
.nvl-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.nvl-gold { color: var(--gold); font-weight: 700; }

/* Ledger */
.nvl-ledger {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 0;
  background: var(--umbra);
  border: 1px solid var(--umbra-line);
  border-radius: 4px;
  flex-shrink: 0;
}
.nvl-ledger-item { padding: 16px 20px; display: flex; flex-direction: column; gap: 2px; }
.nvl-ledger-item + .nvl-ledger-item { border-left: 1px solid var(--umbra-line); }
.nvl-ledger-item dt { font-size: 0.9rem; color: var(--stone); }
.nvl-ledger-item dd { margin: 0; }
.nvl-ledger-value { font-size: 1.5rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.nvl-ledger-value small { font-size: 1rem; font-weight: 400; color: var(--stone); }
.nvl-ledger-value.nvl-at-limit { color: var(--minium-text); }
.nvl-ledger-note { font-size: 0.85rem; color: var(--stone); }

.nvl-empty { margin: 0; padding: 20px 22px; border: 1px dashed var(--umbra-line); border-radius: 4px; color: var(--stone); line-height: 1.5; max-width: 70ch; }
.nvl-note { margin: 0; font-size: 0.9rem; color: var(--stone); line-height: 1.45; }
.nvl-hint { margin: 0; font-size: 0.9rem; color: var(--stone); }

/* Fleets */
.nvl-fleets { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.nvl-fleet { background: var(--umbra); border: 1px solid var(--umbra-line); border-left: 3px solid var(--verdigris); border-radius: 4px; }
.nvl-fleet-head {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
  padding: 14px 18px;
  background: none;
  border: 0;
  font-family: var(--font-text);
  color: var(--bone);
  text-align: left;
  cursor: pointer;
}
.nvl-fleet-head:hover { background: rgba(58, 46, 36, 0.5); }
.nvl-fleet-head > span { color: inherit; }
.nvl-fleet-icon { display: inline-flex; color: var(--verdigris-text) !important; flex-shrink: 0; }
.nvl-fleet-id { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.nvl-fleet-name { font-family: var(--font-display); font-size: 1.05rem; font-weight: 600; }
.nvl-fleet-pos { font-size: 0.85rem; color: var(--stone) !important; }
.nvl-fleet-stat { font-size: 0.92rem; color: var(--stone) !important; white-space: nowrap; }
.nvl-fleet-stat strong { color: var(--bone); font-variant-numeric: tabular-nums; }
.nvl-chevron { display: inline-flex; color: var(--bronze-light) !important; transition: transform 0.15s; }
.nvl-fleet.open .nvl-chevron { transform: rotate(90deg); }

.nvl-fleet-body { padding: 4px 18px 18px; border-top: 1px solid var(--umbra-line); }
.nvl-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 28px; }
.nvl-col { display: flex; flex-direction: column; gap: 20px; min-width: 0; }
.nvl-section { padding-top: 14px; }
.nvl-section h4 { margin: 0 0 10px; font-family: var(--font-text); font-size: 1rem; font-weight: 700; color: var(--bone); }

.nvl-rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.nvl-row { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid rgba(90, 72, 56, 0.45); }
.nvl-row:last-child { border-bottom: 0; }
.nvl-row-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.nvl-army { font-family: var(--font-display); font-weight: 600; }
.nvl-row-num { font-weight: 700; font-variant-numeric: tabular-nums; min-width: 48px; text-align: right; }
.nvl-row-num.nvl-no-room { color: var(--minium-text); }

.nvl-tag { font-size: 0.8rem; padding: 1px 8px; border-radius: 10px; border: 1px solid var(--umbra-line); color: var(--stone); white-space: nowrap; }
.nvl-tag-war { color: var(--minium-text); border-color: rgba(179, 57, 43, 0.6); }
.nvl-tag-transport { color: var(--verdigris-text); border-color: rgba(79, 143, 127, 0.6); }

.nvl-cargo { display: flex; align-items: center; gap: 12px; margin-bottom: 6px; }
.nvl-cargo-bar { flex: 1; height: 8px; border-radius: 4px; background: var(--umbra-deep); overflow: hidden; }
.nvl-cargo-bar > span { display: block; height: 100%; border-radius: 4px; background: var(--verdigris); }
.nvl-cargo-text { font-size: 0.9rem; color: var(--stone); white-space: nowrap; }
.nvl-cargo-text strong { color: var(--bone); }

/* Recruit */
.nvl-recruit { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 10px; }
.nvl-ship { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 4px; }
.nvl-ship.nvl-poor { opacity: 0.6; }
.nvl-ship-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.nvl-ship-name { font-weight: 700; }
.nvl-ship-desc { margin: 0; font-size: 0.85rem; color: var(--stone); line-height: 1.4; }
.nvl-ship-stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 12px; margin: 0; }
.nvl-ship-stats dt { font-size: 0.8rem; color: var(--stone); }
.nvl-ship-stats dd { margin: 0; font-weight: 700; font-variant-numeric: tabular-nums; }
.nvl-ship-stats small { font-weight: 400; color: var(--stone); }
.nvl-ship-buy { display: flex; gap: 6px; margin-top: auto; }
.nvl-qty {
  width: 60px;
  padding: 6px 8px;
  background: var(--umbra);
  border: 1px solid var(--umbra-line);
  border-radius: 3px;
  font-family: var(--font-text);
  font-size: 1rem;
  font-weight: 700;
  color: var(--bone);
  text-align: center;
}
.nvl-qty:focus { outline: 2px solid var(--bronze); outline-offset: 1px; }

.nvl-btn {
  padding: 6px 12px;
  background: transparent;
  border: 1px solid var(--bronze);
  border-radius: 3px;
  font-family: var(--font-text);
  font-size: 0.92rem;
  font-weight: 700;
  color: var(--bronze-light);
  cursor: pointer;
  white-space: nowrap;
}
.nvl-btn:hover:not(:disabled) { background: var(--umbra-light); }
.nvl-btn-primary { flex: 1; background: var(--bronze); color: var(--umbra-deep); }
.nvl-btn-primary:hover:not(:disabled) { background: var(--bronze-light); }
.nvl-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.nvl-gold-on { color: inherit; font-weight: 700; }

@media (max-width: 900px) {
  .nvl-cols { grid-template-columns: 1fr; gap: 8px; }
  .nvl-fleet-head { flex-wrap: wrap; gap: 6px 14px; }
  .nvl-fleet-id { flex-basis: calc(100% - 80px); }
}
@media (max-width: 768px) {
  .nvl { overflow-y: visible; height: auto; }
  .nvl-ledger { grid-template-columns: 1fr 1fr; }
  .nvl-ledger-item:first-child { grid-column: 1 / -1; border-bottom: 1px solid var(--umbra-line); }
  .nvl-ledger-item + .nvl-ledger-item { border-left: 0; }
  .nvl-ledger-item:last-child { border-left: 1px solid var(--umbra-line); }
  .nvl-ledger-item { padding: 12px 14px; }
  .nvl-ledger-value { font-size: 1.2rem; }
}
</style>
