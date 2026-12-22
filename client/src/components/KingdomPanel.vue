<template>
  <div class="fiefs-management">
    <!-- Toolbar: filters from the parent on the left, bulk land upgrade on the right -->
    <div class="kp-toolbar">
      <slot name="filters"></slot>

      <!-- Mobile only: the table header is hidden there, so sorting gets its own control -->
      <label class="kp-field kp-mobile-sort">
        <span>Ordenar por</span>
        <select :value="sortField" @change="setSort($event.target.value, true)">
          <option value="">Sin orden</option>
          <option v-for="opt in SORT_OPTIONS" :key="opt.field" :value="opt.field">{{ opt.label }}</option>
        </select>
      </label>

      <span class="kp-toolbar-spacer"></span>

      <div v-if="landSummary && !landFormOpen" class="kp-bulk">
        <span class="kp-muted">
          {{ upgradableCount('all') }} terreno{{ upgradableCount('all') !== 1 ? 's' : '' }}
          cultivable{{ upgradableCount('all') !== 1 ? 's' : '' }} por debajo del nivel {{ landSummary.max_level }}
        </span>
        <button
          class="kp-btn kp-btn-primary"
          :disabled="upgradableCount('all') === 0"
          :title="upgradableCount('all') === 0 ? 'Todos tus terrenos cultivables están al nivel máximo' : 'Elegir terrenos y niveles a mejorar'"
          @click="openLandForm"
        >Mejorar terrenos</button>
      </div>
    </div>

    <!-- Bulk land upgrade form: always one level up, all-or-nothing -->
    <div v-if="landSummary && landFormOpen" class="kp-land-form">
      <span class="kp-land-title">Mejorar terrenos</span>
      <label class="kp-field kp-field-inline">
        <span>Terreno</span>
        <select v-model="landForm.terrain" :disabled="upgradingAllFarms">
          <option v-for="t in landSummary.terrains" :key="t.key" :value="t.key">
            {{ t.label }} ({{ upgradableCount(t.key) }})
          </option>
        </select>
      </label>
      <label class="kp-field kp-field-inline">
        <span>De nivel</span>
        <select v-model.number="landForm.from" :disabled="upgradingAllFarms">
          <option v-for="lvl in fromLevels" :key="lvl" :value="lvl">
            {{ lvl }} ({{ levelCount(landForm.terrain, lvl) }} terreno{{ levelCount(landForm.terrain, lvl) !== 1 ? 's' : '' }})
          </option>
        </select>
      </label>
      <span class="kp-muted">a nivel <strong class="kp-bone">{{ landForm.from + 1 }}</strong></span>

      <span class="kp-muted kp-land-quote">
        <template v-if="loadingQuote">Calculando…</template>
        <template v-else-if="landQuote && landQuote.count > 0">
          Cuesta <strong class="text-gold">{{ landQuote.total_cost.toLocaleString('es-ES', { useGrouping: 'always' }) }}</strong> de oro
          por {{ landQuote.count }} terreno{{ landQuote.count !== 1 ? 's' : '' }}
          ({{ landQuote.unit_cost.toLocaleString('es-ES', { useGrouping: 'always' }) }} cada uno).
          <span v-if="!canAffordLand" class="text-danger">
            Te faltan {{ Math.ceil(landQuote.total_cost - playerGold).toLocaleString('es-ES', { useGrouping: 'always' }) }} de oro.
          </span>
        </template>
        <template v-else-if="landQuote">No tienes terrenos de ese tipo en el nivel {{ landForm.from }}.</template>
      </span>

      <div class="kp-land-actions">
        <template v-if="!confirmingAllFarms">
          <button class="kp-btn" :disabled="upgradingAllFarms" @click="closeLandForm">Cancelar</button>
          <button
            class="kp-btn kp-btn-primary"
            :disabled="!canAffordLand || upgradingAllFarms || loadingQuote"
            :title="canAffordLand ? '' : (landQuote && landQuote.count > 0 ? 'Oro insuficiente' : 'Nada que mejorar')"
            @click="confirmingAllFarms = true"
          >
            <template v-if="upgradingAllFarms">Mejorando…</template>
            <template v-else-if="landQuote && landQuote.count > 0">Mejorar {{ landQuote.count }} terreno{{ landQuote.count !== 1 ? 's' : '' }}</template>
            <template v-else>Mejorar</template>
          </button>
        </template>
        <template v-else>
          <span class="kp-confirm">¿Gastar {{ landQuote.total_cost.toLocaleString('es-ES', { useGrouping: 'always' }) }} de oro?</span>
          <button class="kp-btn" :disabled="upgradingAllFarms" @click="confirmingAllFarms = false">No</button>
          <button class="kp-btn kp-btn-primary" :disabled="upgradingAllFarms" @click="doUpgradeAllFarms">Sí, mejorar</button>
        </template>
      </div>
    </div>

    <div class="fiefs-table-container">
      <table class="kingdom-table">
        <caption class="sr-only">Centurias de tu reino</caption>
        <thead>
          <tr>
            <th
              v-for="col in COLUMNS"
              :key="col.label"
              scope="col"
              :class="[col.cls, { sortable: col.field, 'is-sorted': col.field && sortField === col.field }]"
              :aria-sort="col.field && sortField === col.field ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined"
            >
              <button v-if="col.field" type="button" class="th-sort" @click="setSort(col.field)">
                {{ col.label }}<span class="sort-icon" v-html="sortIcon(col.field)"></span>
              </button>
              <span v-else :class="{ 'sr-only': col.hidden }">{{ col.label }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="fief in fiefs" :key="fief.h3_index" :class="{ 'capital-row': fief.is_capital }">
            <td class="fief-name-cell">
              <span v-if="fief.is_capital" class="capital-icon" title="Capital del reino" v-html="iconSvg('realm', 18)"></span>
              <span class="fief-name">
                <span class="fief-coords">
                  {{ cellToLatLng(fief.h3_index).map(v => v.toFixed(3)).join(', ') }}
                  <span v-if="fief.is_capital" class="kp-muted fief-tag">capital</span>
                  <span
                    v-if="fief.grace_turns > 0"
                    class="occupation-badge"
                    :title="`Bajo ocupación militar: ${fief.grace_turns} turno${fief.grace_turns !== 1 ? 's' : ''} restante${fief.grace_turns !== 1 ? 's' : ''}`"
                  >ocupada, {{ fief.grace_turns }} turno{{ fief.grace_turns !== 1 ? 's' : '' }}</span>
                </span>
                <span class="fief-h3">{{ fief.h3_index }}</span>
              </span>
            </td>
            <td class="terrain-cell" data-label="Terreno">
              <span class="terrain-dot" :style="{ background: terrainColor(fief.terrain) }"></span>
              <span class="terrain-label">{{ fief.terrain }}</span>
            </td>
            <td class="num text-gold gold-cell" data-label="Oro">{{ formatGold(fief.gold) }}</td>
            <td class="num" data-label="Población">{{ formatPop(fief.population) }}</td>
            <td class="num" data-label="Ánimo" :class="{ 'happiness-low': fief.happiness < 30 }">
              <span
                :title="fief.happiness_delta !== 0 ? `${fief.happiness_delta > 0 ? '+' : ''}${fief.happiness_delta} en el último mes` : 'Sin cambios este mes'"
                class="happiness-value"
              >{{ fief.happiness }} %<span
                  v-if="fief.happiness_delta !== 0"
                  class="happiness-delta"
                  :class="fief.happiness_delta > 0 ? 'delta-positive' : 'delta-negative'"
                > ({{ fief.happiness_delta > 0 ? '+' : '' }}{{ fief.happiness_delta }})</span></span>
            </td>
            <td class="num" data-label="Grano">{{ formatNumber(fief.food) }}</td>
            <td class="num kp-muted mobile-hide" data-label="Autonomía" :class="{ 'text-danger': fief.autonomy < 30 }">
              {{ fief.autonomy === Infinity ? '∞' : fief.autonomy }}
            </td>
            <td class="farm-cell" data-label="Granja">
              <div class="farm-wrap">
                <span class="farm-pips" aria-hidden="true">
                  <span v-for="i in 5" :key="i" class="farm-pip" :class="{ on: i <= fief.farm_level }"></span>
                </span>
                <span class="farm-lvl">{{ fief.farm_level }} de 5</span>
                <button
                  v-if="fief.farm_level < 5 && fief.food_output > 0"
                  class="kp-btn kp-btn-small"
                  :disabled="upgradingFarm === fief.h3_index || props.playerGold < farmCost(fief.farm_level)"
                  :title="`Mejorar la granja por ${farmCost(fief.farm_level).toLocaleString('es-ES', { useGrouping: 'always' })} de oro`"
                  @click="doUpgradeFarm(fief)"
                >{{ upgradingFarm === fief.h3_index ? 'Mejorando…' : 'Mejorar' }}</button>
              </div>
            </td>
            <td class="division-cell mobile-hide" data-label="Comarca">
              <span v-if="fief.division_name" class="division-badge" :title="fief.division_name">
                <span class="division-line" aria-hidden="true"></span>{{ fief.division_name }}
              </span>
              <span v-else class="dimmed-dash">Sin comarca</span>
            </td>
            <td class="num" data-label="Tropas" :class="{ 'dimmed-dash': !fief.total_troops }">
              {{ fief.total_troops ? formatPop(fief.total_troops) : '—' }}
            </td>
            <td class="building-cell mobile-hide" data-label="Edificio">
              <template v-if="fief.fief_building">
                <span
                  v-if="fief.fief_building.is_under_construction"
                  class="building-wip"
                  :title="`En construcción: ${fief.fief_building.name}`"
                >{{ fief.fief_building.name }}, faltan {{ fief.fief_building.turns_left ?? '?' }} turnos</span>
                <span v-else :title="fief.fief_building.name">{{ fief.fief_building.name }}</span>
              </template>
              <span v-else class="dimmed-dash">—</span>
            </td>
            <td class="actions-cell">
              <div class="table-actions">
                <button class="kp-icon-btn" @click="$emit('focusOnFief', fief.h3_index)" title="Ver en el mapa" aria-label="Ver en el mapa" v-html="iconSvg('locate')"></button>
                <button
                  v-if="fief.can_recruit"
                  class="kp-icon-btn"
                  @click="$emit('openRecruitment', fief)"
                  title="Reclutar tropas"
                  aria-label="Reclutar tropas"
                  v-html="iconSvg('troops')"
                ></button>
                <button
                  v-if="!fief.fief_building"
                  class="kp-icon-btn"
                  @click="$emit('openConstruction', fief.h3_index)"
                  title="Construir edificio"
                  aria-label="Construir edificio"
                  v-html="iconSvg('build')"
                ></button>
                <button
                  v-if="fief.fief_building && !fief.fief_building.is_under_construction && fief.fief_building.upgrade"
                  class="kp-icon-btn"
                  @click="$emit('openUpgrade', { h3_index: fief.h3_index, upgrade: fief.fief_building.upgrade })"
                  :title="`Ampliar a ${fief.fief_building.upgrade.name} (${fief.fief_building.upgrade.gold_cost} de oro, ${fief.fief_building.upgrade.turns} turnos)`"
                  :aria-label="`Ampliar a ${fief.fief_building.upgrade.name}`"
                  v-html="iconSvg('upgrade')"
                ></button>
                <!-- Worker hire: Capital or fief with a completed Mercado -->
                <button
                  v-if="canBuyWorkers(fief) && workerTypes.length > 0"
                  class="kp-icon-btn"
                  @click="openWorkerPanel(fief)"
                  title="Contratar trabajador"
                  aria-label="Contratar trabajador"
                  v-html="iconSvg('worker')"
                ></button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="fiefs.length === 0" class="empty-state">
        <p>Ninguna centuria cumple los filtros. Cambia la comarca o la población máxima.</p>
      </div>
    </div>

    <!-- Pagination bar (controlled by parent) -->
    <div v-if="total > 0" class="pagination-bar">
      <span class="kp-muted">{{ rangeStart }} a {{ rangeEnd }} de {{ total }} centurias</span>
      <span class="kp-toolbar-spacer"></span>
      <label class="page-size-row">
        <span class="kp-muted">Filas</span>
        <select
          :value="limit"
          class="page-size-select"
          @change="$emit('change-limit', parseInt($event.target.value))"
        >
          <option :value="10">10</option>
          <option :value="20">20</option>
          <option :value="50">50</option>
        </select>
      </label>
      <div class="pagination-controls">
        <button class="kp-btn kp-btn-small" :disabled="page <= 1" @click="$emit('change-page', page - 1)">Anterior</button>
        <span class="page-indicator">Página {{ page }} de {{ totalPages }}</span>
        <button class="kp-btn kp-btn-small" :disabled="page >= totalPages" @click="$emit('change-page', page + 1)">Siguiente</button>
      </div>
    </div>

    <!-- ── Worker Buy Panel ─────────────────────────────────────────────────── -->
    <Teleport to="body">
      <div v-if="workerPanel.show" class="worker-panel-backdrop" @click.self="closeWorkerPanel">
        <div class="worker-panel" role="dialog" aria-modal="true" aria-labelledby="kp-worker-title" tabindex="-1" ref="workerDialog" @keydown.esc="closeWorkerPanel">
          <div class="worker-panel-header">
            <h2 id="kp-worker-title" class="worker-panel-title">Contratar trabajador</h2>
            <button class="worker-panel-close" @click="closeWorkerPanel" title="Cerrar" aria-label="Cerrar" v-html="iconSvg('close')"></button>
          </div>

          <div class="worker-panel-body">
            <p class="worker-panel-fief">
              En {{ workerPanel.fief?.name || workerPanel.fief?.location_name || (workerPanel.fief ? cellToLatLng(workerPanel.fief.h3_index).map(v => v.toFixed(3)).join(', ') : '') }}<span v-if="workerPanel.fief?.is_capital" class="kp-muted"> (capital)</span>
            </p>

            <div class="worker-type-list">
              <label
                v-for="wt in workerTypes"
                :key="wt.id"
                class="worker-type-option"
                :class="{ selected: workerPanel.selectedTypeId === wt.id }"
              >
                <input
                  type="radio"
                  :value="wt.id"
                  v-model="workerPanel.selectedTypeId"
                  class="worker-type-radio"
                />
                <div class="worker-type-info">
                  <span class="worker-type-name">{{ wt.name }}</span>
                  <span class="worker-type-stats">Vida {{ wt.hp }}, velocidad {{ wt.speed }}, detección {{ wt.detection_range }}</span>
                </div>
                <span class="worker-type-cost" :class="{ 'cost-unaffordable': playerGold < wt.cost }">
                  {{ wt.cost.toLocaleString('es-ES', { useGrouping: 'always' }) }} de oro
                </span>
              </label>
            </div>

            <p v-if="selectedWorkerType && playerGold < selectedWorkerType.cost" class="worker-gold-warning">
              Te faltan {{ Math.ceil(selectedWorkerType.cost - playerGold).toLocaleString('es-ES', { useGrouping: 'always' }) }} de oro.
            </p>
          </div>

          <div class="worker-panel-footer">
            <button type="button" class="worker-btn-cancel" @click="closeWorkerPanel">Cancelar</button>
            <button
              type="button"
              class="worker-btn-hire"
              :disabled="!workerPanel.selectedTypeId || (selectedWorkerType && playerGold < selectedWorkerType.cost)"
              @click="confirmHire"
            >
              {{ selectedWorkerType ? `Contratar por ${selectedWorkerType.cost.toLocaleString('es-ES', { useGrouping: 'always' })} de oro` : 'Contratar' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { cellToLatLng } from 'h3-js';
import { getUpgradeAllFarmsQuote } from '../services/mapApi';
import { iconSvg } from '@/utils/icons.js';

// Table columns; field = server sort key (null = not sortable)
const COLUMNS = [
  { label: 'Centuria',  field: 'h3_index',      cls: 'col-feudo' },
  { label: 'Terreno',   field: 'terrain',       cls: 'col-terreno' },
  { label: 'Oro',       field: 'gold',          cls: 'col-number' },
  { label: 'Población', field: 'population',    cls: 'col-number' },
  { label: 'Ánimo',     field: 'happiness',     cls: 'col-number' },
  { label: 'Grano',     field: 'food',          cls: 'col-number' },
  { label: 'Autonomía', field: 'autonomy',      cls: 'col-number mobile-hide' },
  { label: 'Granja',    field: 'farm_level',    cls: 'col-farm' },
  { label: 'Comarca',   field: 'division_name', cls: 'col-division mobile-hide' },
  { label: 'Tropas',    field: 'total_troops',  cls: 'col-number' },
  { label: 'Edificio',  field: null,              cls: 'col-edificio mobile-hide' },
  { label: 'Acciones',  field: null,              cls: 'col-actions', hidden: true },
];
const SORT_OPTIONS = COLUMNS.filter(c => c.field && !c.cls.includes('mobile-hide'));

const props = defineProps({
  fiefs:             { type: Array,  default: () => [] },
  total:             { type: Number, default: 0 },
  page:              { type: Number, default: 1 },
  limit:             { type: Number, default: 10 },
  sortField:         { type: String, default: '' },
  sortDir:           { type: String, default: 'asc' },
  playerGold:        { type: Number, default: 0 },
  explorationConfig: { type: Object, default: () => ({ gold_cost: 0 }) },
  workerTypes:       { type: Array,  default: () => [] },
});

const emit = defineEmits([
  'focusOnFief', 'exploreFief', 'openRecruitment', 'openConstruction', 'openUpgrade',
  'change-page', 'change-limit', 'sort-change',
  'buyWorker', 'upgradeFarm', 'upgradeAllFarms',
]);

// ── Bulk land upgrade ───────────────────────────────────────────────────────
// The table is paginated, so the server computes counts and cost across all fiefs.
const landSummary        = ref(null);   // { max_level, terrains, levels, gold }
const landQuote          = ref(null);   // { count, unit_cost, total_cost, affordable }
const landFormOpen       = ref(false);
const landForm           = reactive({ terrain: 'all', from: 0 });   // always upgrades one level: from → from + 1
const loadingQuote       = ref(false);
const upgradingAllFarms  = ref(false);
const confirmingAllFarms = ref(false);
let quoteRequestId = 0;

const levelCount = (terrain, lvl) => landSummary.value?.levels?.[terrain]?.[lvl] ?? 0;
const upgradableCount = (terrain) => {
  const max = landSummary.value?.max_level ?? 0;
  let n = 0;
  for (let l = 0; l < max; l++) n += levelCount(terrain, l);
  return n;
};

const fromLevels = computed(() => [...Array(landSummary.value?.max_level ?? 0).keys()]);

const canAffordLand = computed(() =>
  !!landQuote.value && landQuote.value.count > 0 && props.playerGold >= landQuote.value.total_cost
);

const loadLandSummary = async () => {
  try {
    const data = await getUpgradeAllFarmsQuote();
    landSummary.value = data.success ? data : null;
  } catch (err) {
    landSummary.value = null;
    console.error('Error loading land upgrade summary:', err);
  }
};

const loadLandQuote = async () => {
  if (!landFormOpen.value) return;
  const requestId = ++quoteRequestId;   // ignore stale responses when the form changes quickly
  loadingQuote.value = true;
  try {
    const data = await getUpgradeAllFarmsQuote({
      from_level: landForm.from, to_level: landForm.from + 1, terrain: landForm.terrain,
    });
    if (requestId !== quoteRequestId) return;
    if (data.success) {
      landSummary.value = data;
      landQuote.value = data.quote;
    } else {
      landQuote.value = null;
    }
  } catch (err) {
    if (requestId === quoteRequestId) landQuote.value = null;
    console.error('Error loading land upgrade quote:', err);
  } finally {
    if (requestId === quoteRequestId) loadingQuote.value = false;
  }
};

// Default origin level: the lowest level that has fiefs of the chosen terrain
const firstLevelWithFiefs = (terrain) => fromLevels.value.find(l => levelCount(terrain, l) > 0) ?? 0;

const openLandForm = () => {
  landForm.terrain = 'all';
  landForm.from = firstLevelWithFiefs('all');
  confirmingAllFarms.value = false;
  landFormOpen.value = true;
  loadLandQuote();
};

const closeLandForm = () => {
  landFormOpen.value = false;
  confirmingAllFarms.value = false;
  landQuote.value = null;
};

watch(() => landForm.terrain, (terrain) => {
  if (levelCount(terrain, landForm.from) === 0) landForm.from = firstLevelWithFiefs(terrain);
});
watch(() => [landForm.terrain, landForm.from], () => {
  confirmingAllFarms.value = false;
  loadLandQuote();
});

const doUpgradeAllFarms = () => {
  if (upgradingAllFarms.value || !canAffordLand.value) return;
  upgradingAllFarms.value = true;
  emit('upgradeAllFarms', {
    from_level: landForm.from,
    to_level: landForm.from + 1,
    terrain: landForm.terrain,
    expected_cost: landQuote.value.total_cost,
    done: async () => {
      upgradingAllFarms.value = false;
      confirmingAllFarms.value = false;
      await loadLandSummary();
      await loadLandQuote();
    },
  });
};

onMounted(loadLandSummary);
// Single-farm upgrades and page reloads change the fiefs: refresh counts (and quote if open)
watch(() => props.fiefs.map(f => `${f.h3_index}:${f.farm_level}`).join('|'), async () => {
  await loadLandSummary();
  await loadLandQuote();
});

// fromSelect: the mobile sort control picks a field, so it does not toggle direction
const setSort = (field, fromSelect = false) => {
  const dir = !fromSelect && props.sortField === field && props.sortDir === 'asc' ? 'desc' : 'asc';
  emit('sort-change', { field, dir });
};

const sortIcon = (field) => {
  if (props.sortField !== field) return '';
  return iconSvg(props.sortDir === 'asc' ? 'sortAsc' : 'sortDesc', 14);
};

// Harmonised with the map terrain palette ("Tabula aenea")
const TERRAIN_COLORS = {
  'Mar':                '#3f6680',
  'Costa':              '#d3bf8b',
  'Agua':               '#5f8fa3',
  'Río':                '#5f8fa3',
  'Pantanos':           '#6f8a78',
  'Tierras de Cultivo': '#a3ad6e',
  'Tierras de Secano':  '#c4af7a',
  'Estepas':            '#b3a572',
  'Bosque':             '#56703f',
  'Espesuras':          '#47603a',
  'Cerros':             '#a07e55',
  'Colinas':            '#b08d58',
  'Alta Montaña':       '#8a6a4f',
};
const terrainColor = (name) => TERRAIN_COLORS[name] ?? '#6b6b6b';

const upgradingFarm = ref(null);

const farmCost = (level) => 3000 * Math.pow(2, level);

const doUpgradeFarm = async (fief) => {
  if (upgradingFarm.value) return;
  upgradingFarm.value = fief.h3_index;
  try {
    emit('upgradeFarm', { h3_index: fief.h3_index, cost: farmCost(fief.farm_level) });
  } finally {
    upgradingFarm.value = null;
  }
};

const totalPages = computed(() => Math.max(1, Math.ceil(props.total / props.limit)));
const rangeStart = computed(() => props.total === 0 ? 0 : (props.page - 1) * props.limit + 1);
const rangeEnd   = computed(() => Math.min(props.page * props.limit, props.total));

// ── Worker panel state ──────────────────────────────────────────────────────
const workerPanel = reactive({
  show:           false,
  fief:           null,
  selectedTypeId: null,
});

const selectedWorkerType = computed(() =>
  props.workerTypes.find(t => t.id === workerPanel.selectedTypeId) ?? null
);

/** Returns true if a fief is a valid worker hire location */
const canBuyWorkers = (fief) =>
  fief.is_capital ||
  (fief.fief_building?.name === 'Mercado' && !fief.fief_building.is_under_construction);

const workerDialog = ref(null);
const openWorkerPanel = async (fief) => {
  workerPanel.fief = fief;
  workerPanel.selectedTypeId = props.workerTypes[0]?.id ?? null;
  workerPanel.show = true;
  await nextTick();
  workerDialog.value?.focus();
};

const closeWorkerPanel = () => {
  workerPanel.show = false;
  workerPanel.fief = null;
  workerPanel.selectedTypeId = null;
};

const confirmHire = () => {
  if (!workerPanel.fief || !workerPanel.selectedTypeId) return;
  emit('buyWorker', {
    h3_index:       workerPanel.fief.h3_index,
    worker_type_id: workerPanel.selectedTypeId,
    cost:           selectedWorkerType.value?.cost ?? 0,
  });
  closeWorkerPanel();
};

// ── Formatters ──────────────────────────────────────────────────────────────
const formatNumber = (val) => {
  if (val === null || val === undefined || isNaN(val)) return '0';
  if (val >= 1000000) return (val / 1000000).toFixed(1) + 'M';
  if (val >= 1000) return (val / 1000).toFixed(1) + 'k';
  return Math.round(val).toString();
};
const formatPop = (val) => Number(val ?? 0).toLocaleString('es-ES', { useGrouping: 'always' });

const formatGold = (val) => {
  if (val === null || val === undefined || isNaN(val)) return '0';
  return Number(val).toLocaleString('es-ES', { useGrouping: 'always' });
};
</script>

<style scoped>
/* ── Shared bits ─────────────────────────────────────────────────────────── */
.fiefs-management {
  display: flex;
  flex-direction: column;
  gap: 14px;
  color: var(--bone);
  font-family: var(--font-text);
  font-variant-numeric: lining-nums;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.kp-muted { color: var(--stone); }
.kp-bone  { color: var(--bone); }
.text-gold { color: var(--gold); }
.text-danger { color: var(--minium-text); }
.num { text-align: right; font-variant-numeric: tabular-nums; }

.kp-btn {
  height: 38px;
  padding: 0 14px;
  border-radius: 6px;
  border: 1px solid var(--umbra-line);
  background: transparent;
  color: var(--bone);
  font: 500 0.95rem var(--font-text);
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
}
.kp-btn:hover:not(:disabled) { border-color: var(--bronze); }
.kp-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.kp-btn-primary {
  background: var(--bronze);
  border-color: var(--bronze);
  color: var(--umbra);
  font-weight: 700;
}
.kp-btn-primary:hover:not(:disabled) { background: var(--bronze-light); border-color: var(--bronze-light); }
.kp-btn-small {
  height: 28px;
  padding: 0 10px;
  font-size: 0.82rem;
  color: var(--bronze-light);
}
.kp-btn-small.kp-btn:disabled { color: var(--stone); }

.kp-icon-btn {
  width: 34px;
  height: 34px;
  display: inline-grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--stone);
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.kp-icon-btn:hover { background: var(--umbra-light); color: var(--bone); }

/* ── Toolbar: filters + bulk upgrade ─────────────────────────────────────── */
.kp-toolbar {
  display: flex;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: 12px 14px;
}
.kp-toolbar-spacer { flex: 1; }

.kp-bulk {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 14px;
  font-size: 0.9rem;
}

/* Filter fields: used by this panel and by the parent's filters slot */
.kp-field,
.kp-toolbar :slotted(.kp-field) {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 0.82rem;
  color: var(--stone);
}
.kp-field select,
.kp-toolbar :slotted(.kp-field select),
.kp-toolbar :slotted(.kp-field input),
.page-size-select {
  height: 38px;
  padding: 0 10px;
  box-sizing: border-box;
  border: 1px solid var(--umbra-line);
  border-radius: 6px;
  background: var(--umbra-light);
  color: var(--bone);
  font: 0.95rem var(--font-text);
}
.kp-field select:focus,
.kp-toolbar :slotted(.kp-field select:focus),
.kp-toolbar :slotted(.kp-field input:focus),
.page-size-select:focus {
  outline: none;
  border-color: var(--bronze);
}
.kp-field-inline { flex-direction: row; align-items: center; gap: 8px; }

.kp-mobile-sort { display: none; }

/* ── Bulk land upgrade form ──────────────────────────────────────────────── */
.kp-land-form {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 18px;
  padding: 12px 16px;
  border: 1px solid var(--umbra-line);
  border-radius: 8px;
  background: var(--umbra-light);
  font-size: 0.9rem;
}
.kp-land-form .kp-field select { background: var(--umbra); }
.kp-land-title { font-weight: 700; color: var(--bone); }
.kp-land-quote { flex: 1 1 260px; }
.kp-land-actions { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.kp-confirm { color: var(--gold); font-weight: 600; }

/* ── Table ───────────────────────────────────────────────────────────────── */
/* No overflow here: the parent wrapper scrolls, which keeps the sticky header working */

.kingdom-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9rem;
  color: var(--bone);
}

.kingdom-table th {
  position: sticky;
  top: 0;
  z-index: 2;
  height: 40px;
  padding: 0 10px;
  background: var(--umbra);
  border-bottom: 1px solid var(--umbra-line);
  color: var(--stone);
  font: 500 0.82rem var(--font-text);
  text-align: left;
  white-space: nowrap;
  user-select: none;
}
.kingdom-table th.col-number { text-align: right; }

.th-sort {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.th-sort:hover,
.kingdom-table th.is-sorted { color: var(--bone); }
.kingdom-table th.is-sorted { font-weight: 700; }
.sort-icon { display: inline-flex; color: var(--bronze-light); }

.kingdom-table td {
  height: 52px;
  padding: 0 10px;
  border-bottom: 1px solid var(--umbra-light);
  vertical-align: middle;
}

.kingdom-table tbody tr { transition: background-color 0.15s; }
.kingdom-table tbody tr:hover { background: var(--umbra-light); }

.fief-name-cell { white-space: nowrap; }
.fief-name-cell,
.fief-name { display: flex; align-items: center; gap: 10px; }
.fief-name { flex-direction: column; align-items: flex-start; gap: 0; line-height: 1.25; }
.capital-icon { display: inline-flex; color: var(--bone); }
.fief-coords { color: var(--bone); font-size: 0.95rem; }
.fief-tag { font-size: 0.82rem; }
.fief-h3 { color: #8a7e6c; font-size: 0.75rem; font-variant-numeric: tabular-nums; }

.occupation-badge {
  margin-left: 6px;
  font-size: 0.78rem;
  color: var(--minium-text);
  cursor: help;
}

.terrain-cell { white-space: nowrap; }
.terrain-dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  margin-right: 8px;
  border-radius: 2px;
  vertical-align: baseline;
}

.gold-cell { font-weight: 700; }
.happiness-low { color: var(--minium-text); font-weight: 600; }
.happiness-value { white-space: nowrap; cursor: default; }
.happiness-delta { font-size: 0.8em; }
.delta-positive { color: var(--verdigris-text); }
.delta-negative { color: var(--minium-text); }

.farm-wrap { display: flex; align-items: center; gap: 10px; white-space: nowrap; }
.farm-pips { display: inline-flex; gap: 3px; }
.farm-pip {
  width: 8px;
  height: 8px;
  border-radius: 2px;
  box-sizing: border-box;
  border: 1px solid var(--umbra-line);
}
.farm-pip.on { background: var(--verdigris-text); border-color: var(--verdigris-text); }
.farm-lvl { color: var(--stone); font-size: 0.82rem; font-variant-numeric: tabular-nums; }
.farm-wrap .kp-btn { margin-left: auto; }

.division-cell { white-space: nowrap; }
.division-badge { display: inline-flex; align-items: center; gap: 8px; }
.division-line { width: 14px; border-top: 2px dashed var(--bronze-light); }

.dimmed-dash { color: #8a7e6c; }

.building-cell { white-space: nowrap; max-width: 160px; overflow: hidden; text-overflow: ellipsis; }
.building-wip { color: var(--bronze-light); }

.actions-cell { text-align: right; }
.table-actions { display: inline-flex; gap: 2px; justify-content: flex-end; }

.empty-state {
  padding: 32px;
  text-align: center;
  color: var(--stone);
}

/* ── Pagination ──────────────────────────────────────────────────────────── */
.pagination-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 16px;
  font-size: 0.85rem;
}
.page-size-row { display: flex; align-items: center; gap: 8px; }
.page-size-select { height: 32px; }
.pagination-controls { display: flex; align-items: center; gap: 10px; }
.page-indicator { color: var(--bone); font-variant-numeric: tabular-nums; }
.pagination-controls .kp-btn-small { color: var(--bone); }

/* ── Worker Buy Panel ─────────────────────────────────────────────────────── */
.worker-panel-backdrop {
  position: fixed; inset: 0; z-index: 9000;
  display: flex; align-items: center; justify-content: center; padding: 16px;
  background: rgba(20, 15, 11, 0.72);
}
.worker-panel {
  width: 100%; max-width: 440px; display: flex; flex-direction: column;
  background: var(--umbra); border: 1px solid var(--umbra-line); border-top: 3px solid var(--bronze); border-radius: 4px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6);
  font-family: var(--font-text); font-variant-numeric: lining-nums; color: var(--bone);
}
.worker-panel:focus { outline: none; }
.worker-panel-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 18px 10px; }
.worker-panel-title { margin: 0; font-family: var(--font-display); font-size: 1.15rem; font-weight: 600; color: var(--bone); }
.worker-panel-close {
  width: 34px; height: 34px; display: inline-grid; place-items: center; padding: 0;
  background: none; border: 1px solid var(--umbra-line); border-radius: 3px; color: var(--stone); cursor: pointer;
}
.worker-panel-close:hover { color: var(--bone); border-color: var(--bronze); }
.worker-panel-body { padding: 4px 18px 16px; display: flex; flex-direction: column; gap: 12px; }
.worker-panel-fief { margin: 0; color: var(--stone); }
.worker-type-list { display: flex; flex-direction: column; gap: 6px; }
.worker-type-option {
  display: flex; align-items: center; gap: 12px; padding: 10px 12px; cursor: pointer;
  background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 3px;
}
.worker-type-option:hover { border-color: var(--bronze); }
.worker-type-option.selected { border-color: var(--bronze-light); background: var(--umbra-light); box-shadow: inset 3px 0 0 var(--bronze); }
.worker-type-option:focus-within { outline: 2px solid var(--bronze-light); outline-offset: 2px; }
.worker-type-radio { width: 16px; height: 16px; flex-shrink: 0; accent-color: var(--bronze); }
.worker-type-info { flex: 1; display: flex; flex-direction: column; gap: 2px; }
.worker-type-name { font-weight: 700; color: var(--bone); }
.worker-type-name::first-letter { text-transform: uppercase; }
.worker-type-stats { font-size: 0.88rem; color: var(--stone); }
.worker-type-cost { white-space: nowrap; font-weight: 700; color: var(--gold); }
.worker-type-cost.cost-unaffordable { color: var(--minium-text); }
.worker-gold-warning { margin: 0; padding: 8px 12px; border-left: 3px solid var(--minium); background: var(--umbra-deep); color: var(--minium-text); }
.worker-panel-footer { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 18px 16px; border-top: 1px solid var(--umbra-line); }
.worker-btn-cancel, .worker-btn-hire {
  padding: 8px 16px; border-radius: 3px; cursor: pointer; font-family: var(--font-text); font-size: 0.95rem;
}
.worker-btn-cancel { background: none; border: 1px solid var(--umbra-line); color: var(--stone); }
.worker-btn-cancel:hover { color: var(--bone); border-color: var(--bronze); }
.worker-btn-hire { background: var(--bronze); border: 1px solid var(--bronze); color: var(--umbra-deep); font-weight: 700; }
.worker-btn-hire:hover:not(:disabled) { background: var(--bronze-light); }
.worker-btn-hire:disabled { opacity: 0.45; cursor: not-allowed; }
.worker-btn-cancel:focus-visible, .worker-btn-hire:focus-visible, .worker-panel-close:focus-visible, .kp-icon-btn:focus-visible, .kp-btn:focus-visible, .th-sort:focus-visible {
  outline: 2px solid var(--bronze-light); outline-offset: 2px;
}
@media (max-width: 600px) {
  .worker-panel-backdrop { padding: 0; align-items: stretch; }
  .worker-panel { max-width: none; border-radius: 0; }
  .worker-panel-body { flex: 1; }
}

/* ── Mobile: each centuria becomes a card ────────────────────────────────── */
@media (max-width: 768px), (max-height: 480px) and (orientation: landscape) {
  .mobile-hide { display: none !important; }

  .kp-mobile-sort { display: flex; }
  .kp-toolbar { align-items: stretch; }
  .kp-toolbar > *,
  .kp-toolbar :slotted(.kp-field) { flex: 1 1 140px; }
  .kp-toolbar-spacer { display: none; }
  .kp-bulk { flex-basis: 100%; justify-content: space-between; }

  .kp-land-form { padding: 12px; }
  .kp-land-form .kp-field-inline { flex: 1 1 140px; }
  .kp-land-form .kp-field-inline select { flex: 1; min-width: 0; }
  .kp-land-actions { width: 100%; justify-content: flex-end; }

  .kingdom-table thead { display: none; }
  .kingdom-table,
  .kingdom-table tbody { display: block; }

  .kingdom-table tbody tr {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px 12px;
    margin-bottom: 10px;
    padding: 12px;
    border: 1px solid var(--umbra-line);
    border-radius: 8px;
    background: var(--umbra);
  }
  .kingdom-table tbody tr:hover { background: var(--umbra); }

  .kingdom-table td {
    height: auto;
    padding: 0;
    border: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    text-align: left;
    min-width: 0;
  }
  .kingdom-table td[data-label]::before {
    content: attr(data-label);
    font-size: 0.75rem;
    font-weight: 400;
    color: var(--stone);
  }

  .fief-name-cell,
  .terrain-cell,
  .farm-cell,
  .actions-cell { grid-column: 1 / -1; }

  .fief-name-cell { flex-direction: row !important; white-space: normal; }
  .terrain-cell { flex-direction: row !important; align-items: center; }
  .terrain-cell::before { display: none; }

  .farm-wrap .kp-btn { margin-left: auto; height: 36px; }

  .actions-cell { border-top: 1px solid var(--umbra-light) !important; padding-top: 8px !important; }
  .table-actions { justify-content: flex-start; gap: 6px; }
  .kp-icon-btn { width: 42px; height: 42px; border: 1px solid var(--umbra-line); }

  .pagination-bar { justify-content: space-between; }
  .pagination-controls { width: 100%; justify-content: space-between; }
}
</style>
