<template>
  <Teleport to="body">
    <Transition name="atp-fade">
      <div v-if="show" class="atp-backdrop" @click.self="$emit('close')">
        <div class="atp" role="dialog" aria-modal="true" aria-labelledby="atp-title">

          <header class="atp-head">
            <div>
              <h2 id="atp-title" class="atp-title">Unir y repartir ejércitos</h2>
              <p class="atp-sub">{{ fiefName || 'Ejércitos en el mismo territorio' }}. Mueve cada barra para decidir con qué se queda cada uno.</p>
            </div>
            <button type="button" class="atp-close" @click="$emit('close')" aria-label="Cerrar" v-html="iconSvg('close', 18)"></button>
          </header>

          <div class="atp-body">
            <div v-if="coLocated.length > 1" class="atp-pick">
              <label for="atp-b">Repartir con</label>
              <select id="atp-b" class="atp-select" v-model="selectedBId" @change="onSelectB">
                <option v-for="a in coLocated" :key="a.army_id" :value="a.army_id">
                  {{ a.name }}{{ a.is_garrison ? ' (guarnición)' : '' }}
                </option>
              </select>
            </div>

            <p v-if="loading" class="atp-state">Cargando los ejércitos…</p>
            <p v-else-if="errorMsg" class="atp-state atp-state--err">{{ errorMsg }}</p>

            <template v-else-if="armyA && armyB">
              <div class="atp-sides" aria-hidden="true">
                <span class="atp-side atp-side--a">
                  <span class="atp-swatch"></span>{{ armyA.army.name }}
                  <span v-if="armyA.army.is_garrison" class="atp-tag">Guarnición</span>
                </span>
                <span class="atp-side atp-side--b">
                  <span v-if="armyB.army.is_garrison" class="atp-tag">Guarnición</span>
                  {{ armyB.army.name }}<span class="atp-swatch"></span>
                </span>
              </div>

              <section class="atp-group" aria-labelledby="atp-troops">
                <h3 id="atp-troops" class="atp-group-title">Tropas</h3>
                <p v-if="!troopRows.length" class="atp-state">Ninguno de los dos tiene tropas.</p>
                <ul v-else class="atp-rows">
              <li v-for="r in troopRows" :key="r.id" class="atp-row">
                <div class="atp-row-head">
                  <span class="atp-row-name">{{ r.label }}</span>
                  <span class="atp-row-total">{{ fmtNum(r.total) }} en total</span>
                </div>
                <div class="atp-split">
                  <span class="atp-val atp-val--a">{{ fmtNum(r.a) }}</span>
                  <input type="range" class="atp-slider" :min="0" :max="r.total" step="1" :value="r.a"
                    :disabled="r.total === 0" :style="sliderStyle(r.a, r.total)"
                    :aria-label="`${r.label} para ${armyA.army.name}`" :aria-valuetext="`${fmtNum(r.a)} para ${armyA.army.name}, ${fmtNum(r.total - r.a)} para ${armyB.army.name}`"
                    @input="onTroopSlider(r.id, $event)" />
                  <span class="atp-val atp-val--b">{{ fmtNum(r.total - r.a) }}</span>
                </div>
                <label class="atp-exact">
                  <span>Exacto para {{ armyA.army.name }}</span>
                  <input type="number" class="atp-input" :min="0" :max="r.total" step="1" :value="r.a" @change="onTroopInput(r.id, $event)" />
                </label>
              </li>
                </ul>
              </section>

              <section class="atp-group" aria-labelledby="atp-prov">
                <h3 id="atp-prov" class="atp-group-title">Suministros</h3>
                <ul class="atp-rows">
              <li v-for="r in provRows" :key="r.id" class="atp-row">
                <div class="atp-row-head">
                  <span class="atp-row-name">{{ r.label }}</span>
                  <span class="atp-row-total">{{ fmtNum(r.total) }} en total</span>
                </div>
                <div class="atp-split">
                  <span class="atp-val atp-val--a">{{ fmtNum(r.a) }}</span>
                  <input type="range" class="atp-slider" :min="0" :max="r.total" step="1" :value="r.a"
                    :disabled="r.total === 0" :style="sliderStyle(r.a, r.total)"
                    :aria-label="`${r.label} para ${armyA.army.name}`" :aria-valuetext="`${fmtNum(r.a)} para ${armyA.army.name}, ${fmtNum(r.total - r.a)} para ${armyB.army.name}`"
                    @input="onProvSlider(r.id, $event)" />
                  <span class="atp-val atp-val--b">{{ fmtNum(r.total - r.a) }}</span>
                </div>
                <label class="atp-exact">
                  <span>Exacto para {{ armyA.army.name }}</span>
                  <input type="number" class="atp-input" :min="0" :max="r.total" step="1" :value="r.a" @change="onProvInput(r.id, $event)" />
                </label>
              </li>
                </ul>
              </section>

              <p v-if="applyError" class="atp-msg" role="alert">{{ applyError }}</p>

              <div v-if="confirmMerge" class="atp-confirm" role="alertdialog" aria-labelledby="atp-confirm-text">
                <p id="atp-confirm-text">
                  Todos tus ejércitos de este territorio pasarán a {{ armyA.army.name }} con sus tropas y suministros, y los demás dejarán de existir.
                </p>
                <div class="atp-foot-actions">
                  <button type="button" class="atp-btn atp-btn--quiet" @click="confirmMerge = false">Cancelar</button>
                  <button type="button" class="atp-btn atp-btn--primary" :disabled="merging" @click="mergeAll">
                    {{ merging ? 'Uniendo…' : `Unir todo en ${armyA.army.name}` }}
                  </button>
                </div>
              </div>

              <footer v-else class="atp-foot">
                <button type="button" class="atp-btn atp-btn--quiet" @click="confirmMerge = true" :disabled="applying || merging">Unir todo en uno</button>
                <div class="atp-foot-actions">
                  <button type="button" class="atp-btn atp-btn--quiet" @click="resetAllocations" :disabled="applying || !hasChanges">Deshacer cambios</button>
                  <button type="button" class="atp-btn atp-btn--primary" @click="applyTransfers" :disabled="applying || !hasChanges">
                    {{ applying ? 'Aplicando…' : 'Aplicar el reparto' }}
                  </button>
                </div>
              </footer>
            </template>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import * as mapApi from '@/services/mapApi.js';
import { iconSvg } from '../utils/icons.js';

const props = defineProps({
  show:     { type: Boolean, default: false },
  armyAId:  { type: Number, required: true },
  armyBId:  { type: Number, default: null },
  h3_index: { type: String, required: true },
  fiefName: { type: String, default: '' },
});

const emit = defineEmits(['close', 'done']);

// ── State ──────────────────────────────────────────────────────────────────
const loading    = ref(false);
const applying   = ref(false);
const merging    = ref(false);
const errorMsg   = ref('');
const applyError = ref('');
const confirmMerge = ref(false);

const armyA     = ref(null);  // { army: {}, troops: [] }
const armyB     = ref(null);
const coLocated = ref([]);
const selectedBId = ref(null);

// allocationsA[uid] = quantity assigned to Army A  (0..total)
const allocationsA    = ref({});  // troops
const provAllocationsA = ref({}); // provisions (rounded integers for slider)

const PROVISIONS = [
  { key: 'gold',  label: 'Oro'    },
  { key: 'food',  label: 'Comida' },
  // DISABLED: wood, stone, iron
];

// ── Raw data helpers ───────────────────────────────────────────────────────
function rawQtyA(uid) {
  if (!armyA.value) return 0;
  const row = armyA.value.troops.find(t => t.unit_type_id === uid);
  return row ? parseInt(row.quantity) : 0;
}
function rawQtyB(uid) {
  if (!armyB.value) return 0;
  const row = armyB.value.troops.find(t => t.unit_type_id === uid);
  return row ? parseInt(row.quantity) : 0;
}
function rawProvA(key) {
  if (!armyA.value) return 0;
  return Math.round(parseFloat(armyA.value.army[`${key}_provisions`] || 0));
}
function rawProvB(key) {
  if (!armyB.value) return 0;
  return Math.round(parseFloat(armyB.value.army[`${key}_provisions`] || 0));
}

// ── Derived values ─────────────────────────────────────────────────────────
const allUnitTypes = computed(() => {
  const map = {};
  for (const t of (armyA.value?.troops || []))
    map[t.unit_type_id] = { unit_type_id: t.unit_type_id, unit_name: t.unit_name };
  for (const t of (armyB.value?.troops || []))
    map[t.unit_type_id] = { unit_type_id: t.unit_type_id, unit_name: t.unit_name };
  return Object.values(map).sort((a, b) => a.unit_name.localeCompare(b.unit_name));
});

const troopRows = computed(() => allUnitTypes.value.map(ut => ({
  id: ut.unit_type_id, label: ut.unit_name, total: troopTotal(ut.unit_type_id), a: troopAllocA(ut.unit_type_id),
})));
const provRows = computed(() => PROVISIONS.map(p => ({
  id: p.key, label: p.label, total: provTotal(p.key), a: provAllocA(p.key),
})));

function troopTotal(uid) { return rawQtyA(uid) + rawQtyB(uid); }
function troopAllocA(uid) { return allocationsA.value[uid] ?? rawQtyA(uid); }

function provTotal(key) { return rawProvA(key) + rawProvB(key); }
function provAllocA(key) { return provAllocationsA.value[key] ?? rawProvA(key); }

const hasChanges = computed(() => {
  for (const ut of allUnitTypes.value) {
    if (troopAllocA(ut.unit_type_id) !== rawQtyA(ut.unit_type_id)) return true;
  }
  for (const p of PROVISIONS) {
    if (provAllocA(p.key) !== rawProvA(p.key)) return true;
  }
  return false;
});

// ── Slider fill: share kept by A, as a CSS variable read by the track ─────
function sliderStyle(value, max) {
  if (max === 0) return { '--pct': '0%' };
  return { '--pct': `${Math.round((value / max) * 100)}%` };
}
const fmtNum = (n) => Number(n || 0).toLocaleString('es-ES', { useGrouping: 'always' });

// ── Controls ───────────────────────────────────────────────────────────────
function onTroopSlider(uid, event) {
  allocationsA.value = { ...allocationsA.value, [uid]: parseInt(event.target.value) };
}
function onTroopInput(uid, event) {
  const val = Math.min(Math.max(parseInt(event.target.value) || 0, 0), troopTotal(uid));
  allocationsA.value = { ...allocationsA.value, [uid]: val };
  event.target.value = val;
}

function onProvSlider(key, event) {
  provAllocationsA.value = { ...provAllocationsA.value, [key]: parseInt(event.target.value) };
}
function onProvInput(key, event) {
  const val = Math.min(Math.max(parseInt(event.target.value) || 0, 0), provTotal(key));
  provAllocationsA.value = { ...provAllocationsA.value, [key]: val };
  event.target.value = val;
}

function resetAllocations() {
  allocationsA.value     = {};
  provAllocationsA.value = {};
  applyError.value       = '';
  confirmMerge.value     = false;
}

function setMergeAllocations() {
  const ta = {};
  for (const ut of allUnitTypes.value) ta[ut.unit_type_id] = troopTotal(ut.unit_type_id);
  allocationsA.value = ta;
  const pa = {};
  for (const p of PROVISIONS) pa[p.key] = provTotal(p.key);
  provAllocationsA.value = pa;
}

// ── Data loading ───────────────────────────────────────────────────────────
async function loadData() {
  if (!props.show) return;
  loading.value    = true;
  errorMsg.value   = '';
  applyError.value = '';
  try {
    const targetBId = selectedBId.value;
    const [detailA, detailB, hexRes] = await Promise.all([
      mapApi.getArmyDetail(props.armyAId),
      targetBId ? mapApi.getArmyDetail(targetBId) : Promise.resolve(null),
      mapApi.getArmiesAtHex(props.h3_index),
    ]);

    armyA.value = detailA?.success ? { army: detailA.army, troops: detailA.troops } : null;
    armyB.value = detailB?.success ? { army: detailB.army, troops: detailB.troops } : null;

    coLocated.value = (hexRes?.armies || []).filter(a => a.army_id !== props.armyAId);

    if (!selectedBId.value && coLocated.value.length > 0) {
      const preferred = props.armyBId
        ? coLocated.value.find(a => a.army_id === props.armyBId)
        : null;
      selectedBId.value = preferred?.army_id ?? coLocated.value[0].army_id;
      if (!armyB.value) {
        const d = await mapApi.getArmyDetail(selectedBId.value);
        armyB.value = d?.success ? { army: d.army, troops: d.troops } : null;
      }
    }

    resetAllocations();
    if (!armyA.value) errorMsg.value = 'No se pudo cargar este ejército.';
    if (!armyB.value) errorMsg.value = (errorMsg.value ? errorMsg.value + ' ' : '') + 'No hay otro ejército tuyo en este territorio con el que repartir.';
  } catch {
    errorMsg.value = 'No se pudieron cargar los ejércitos.';
  } finally {
    loading.value = false;
  }
}

async function onSelectB() {
  armyB.value = null;
  resetAllocations();
  loading.value = true;
  try {
    const d = await mapApi.getArmyDetail(selectedBId.value);
    armyB.value = d?.success ? { army: d.army, troops: d.troops } : null;
  } finally {
    loading.value = false;
  }
}

// ── Apply ──────────────────────────────────────────────────────────────────
async function applyTransfers() {
  applyError.value = '';
  applying.value   = true;
  const bId = parseInt(selectedBId.value || props.armyBId);
  try {
    // Troops: compare allocation vs original
    const troopsAtoB = [];
    const troopsBtoA = [];
    for (const ut of allUnitTypes.value) {
      const uid   = ut.unit_type_id;
      const delta = troopAllocA(uid) - rawQtyA(uid); // positive = B→A, negative = A→B
      if (delta > 0) troopsBtoA.push({ unit_type_id: uid, quantity:  delta });
      if (delta < 0) troopsAtoB.push({ unit_type_id: uid, quantity: -delta });
    }

    // Provisions
    const provAtoBFields = {};
    const provBtoAFields = {};
    for (const p of PROVISIONS) {
      const delta = provAllocA(p.key) - rawProvA(p.key);
      if (delta > 0) provBtoAFields[p.key] =  delta;
      if (delta < 0) provAtoBFields[p.key] = -delta;
    }

    const hasAtoB = troopsAtoB.length > 0 || Object.keys(provAtoBFields).length > 0;
    const hasBtoA = troopsBtoA.length > 0 || Object.keys(provBtoAFields).length > 0;

    if (!hasAtoB && !hasBtoA) { applyError.value = 'No has cambiado el reparto.'; return; }

    let dissolved = false;
    if (hasAtoB) {
      const res = await mapApi.transferArmy(props.armyAId, bId, troopsAtoB, provAtoBFields);
      if (!res.success) { applyError.value = res.message; return; }
      if (res.dissolved_army_id) dissolved = true;
    }
    if (hasBtoA && !dissolved) {
      const res = await mapApi.transferArmy(bId, props.armyAId, troopsBtoA, provBtoAFields);
      if (!res.success) { applyError.value = res.message; return; }
      if (res.dissolved_army_id) dissolved = true;
    }

    emit('done');
    if (dissolved) {
      emit('close');
    } else {
      resetAllocations();
      await loadData();
    }
  } catch (e) {
    applyError.value = e?.response?.data?.message || 'No se pudo aplicar el reparto.';
  } finally {
    applying.value = false;
  }
}

async function mergeAll() {
  // Set sliders to max then apply — uses existing /merge endpoint for clean dissolution
  confirmMerge.value = false;
  merging.value    = true;
  applyError.value = '';
  try {
    const res = await mapApi.mergeArmies(props.armyAId, props.h3_index);
    if (!res.success) {
      applyError.value = res.message;
    } else {
      emit('done');
      emit('close');
    }
  } catch (e) {
    applyError.value = e?.response?.data?.message || 'No se pudieron unir los ejércitos.';
  } finally {
    merging.value = false;
  }
}

// ── Lifecycle ──────────────────────────────────────────────────────────────
watch(() => props.show, (val) => {
  if (val) {
    selectedBId.value = props.armyBId || null;
    resetAllocations();
    loadData();
  }
}, { immediate: true });

function onKeydown(e) { if (e.key === 'Escape' && props.show) emit('close'); }
onMounted(() => document.addEventListener('keydown', onKeydown));
onUnmounted(() => document.removeEventListener('keydown', onKeydown));
</script>

<style scoped>
.atp-fade-enter-active, .atp-fade-leave-active { transition: opacity 0.15s; }
.atp-fade-enter-from, .atp-fade-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .atp-fade-enter-active, .atp-fade-leave-active { transition: none; } }

.atp-backdrop {
  position: fixed; inset: 0; z-index: 9600;
  display: flex; align-items: center; justify-content: center;
  padding: 24px; background: rgba(20, 15, 11, 0.72);
}
.atp {
  --side-a: var(--bronze-light);
  --side-b: var(--verdigris-text);
  display: flex; flex-direction: column;
  width: 100%; max-width: 640px; max-height: min(90vh, 900px);
  background: var(--umbra); border: 1px solid var(--umbra-line); border-top: 3px solid var(--bronze); border-radius: 4px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6);
  font-family: var(--font-text); color: var(--bone); font-variant-numeric: lining-nums;
}
.atp-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding: 18px 22px 14px; border-bottom: 1px solid var(--umbra-line); }
.atp-title { margin: 0; font-family: var(--font-display); font-size: 1.3rem; font-weight: 600; color: var(--bone); }
.atp-sub { margin: 4px 0 0; color: var(--stone); line-height: 1.45; }
.atp-close {
  display: grid; place-items: center; width: 34px; height: 34px; flex-shrink: 0; padding: 0;
  background: none; border: 1px solid var(--umbra-line); border-radius: 3px; color: var(--stone); cursor: pointer;
}
.atp-close:hover { color: var(--bone); border-color: var(--bronze); }
.atp-body { padding: 14px 22px 22px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; }
.atp-state { margin: 0; padding: 14px 16px; border: 1px dashed var(--umbra-line); border-radius: 4px; color: var(--stone); }
.atp-state--err { color: var(--minium-text); border-color: var(--minium); }

.atp-pick { display: flex; align-items: center; gap: 10px; color: var(--stone); }
.atp-select {
  flex: 1; padding: 7px 10px; background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 3px;
  font-family: var(--font-text); font-size: 1rem; color: var(--bone);
}

/* Who is who */
.atp-sides { display: flex; justify-content: space-between; gap: 12px; padding-bottom: 10px; border-bottom: 1px solid var(--umbra-line); }
.atp-side { display: inline-flex; align-items: center; gap: 8px; font-family: var(--font-display); font-weight: 600; }
.atp-side--a { color: var(--side-a); }
.atp-side--b { color: var(--side-b); text-align: right; }
.atp-swatch { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: var(--stone); }
.atp-side--a .atp-swatch { background: var(--side-a); }
.atp-side--b .atp-swatch { background: var(--side-b); }
.atp-tag { padding: 0 8px; border: 1px solid var(--umbra-line); border-radius: 10px; font-family: var(--font-text); font-weight: 500; font-size: 0.8rem; color: var(--stone); }

.atp-group { display: flex; flex-direction: column; gap: 8px; }
.atp-group-title { margin: 0; font-family: var(--font-text); font-size: 1.02rem; font-weight: 700; color: var(--bone); }
.atp-rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.atp-row { display: flex; flex-direction: column; gap: 6px; padding: 10px 0; }
.atp-row + .atp-row { border-top: 1px solid rgba(90, 72, 56, 0.45); }
.atp-row-head { display: flex; justify-content: space-between; gap: 10px; }
.atp-row-name { font-weight: 700; }
.atp-row-total { color: var(--stone); font-size: 0.9rem; }

.atp-split { display: grid; grid-template-columns: 64px 1fr 64px; align-items: center; gap: 12px; }
.atp-val { font-weight: 700; font-size: 1.05rem; font-variant-numeric: tabular-nums; }
.atp-val--a { color: var(--side-a); }
.atp-val--b { color: var(--side-b); text-align: right; }

.atp-slider {
  -webkit-appearance: none; appearance: none; width: 100%; height: 8px; margin: 0; border-radius: 4px; cursor: pointer;
  background: linear-gradient(to right, var(--bronze) 0 var(--pct), var(--verdigris) var(--pct) 100%);
}
.atp-slider:disabled { opacity: 0.35; cursor: not-allowed; }
.atp-slider::-webkit-slider-thumb {
  -webkit-appearance: none; width: 18px; height: 18px; border-radius: 50%;
  background: var(--bone); border: 2px solid var(--umbra-deep); box-shadow: 0 0 0 1px var(--umbra-line);
}
.atp-slider::-moz-range-thumb {
  width: 16px; height: 16px; border-radius: 50%;
  background: var(--bone); border: 2px solid var(--umbra-deep);
}
.atp-slider:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 4px; }

.atp-exact { display: flex; align-items: center; justify-content: flex-start; gap: 10px; font-size: 0.88rem; }
.atp-exact > span { color: var(--stone); }
.atp-input {
  width: 96px; padding: 4px 8px; background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 3px;
  font-family: var(--font-text); font-size: 0.95rem; font-weight: 700; color: var(--bone); font-variant-numeric: lining-nums tabular-nums;
}
.atp-input:focus { outline: 2px solid var(--bronze); outline-offset: 1px; border-color: var(--bronze); }

.atp-msg { margin: 0; color: var(--minium-text); }
.atp-confirm { display: flex; flex-direction: column; gap: 12px; padding: 12px 14px; background: var(--umbra-deep); border-left: 3px solid var(--bronze); }
.atp-confirm p { margin: 0; line-height: 1.5; }
.atp-foot { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; padding-top: 4px; }
.atp-foot-actions { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }

.atp-btn {
  display: inline-flex; align-items: center; justify-content: center; padding: 8px 16px;
  background: none; border: 1px solid var(--bronze); border-radius: 3px; cursor: pointer; white-space: nowrap;
  font-family: var(--font-text); font-size: 0.95rem; font-weight: 700; color: var(--bronze-light);
}
.atp-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.atp-btn--primary { background: var(--bronze); color: var(--umbra-deep); }
.atp-btn--primary:hover:not(:disabled) { background: var(--bronze-light); }
.atp-btn--quiet { border-color: var(--umbra-line); color: var(--stone); font-weight: 500; }
.atp-btn--quiet:hover:not(:disabled) { color: var(--bone); border-color: var(--bronze); }
.atp-close:focus-visible, .atp-btn:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 2px; }

@media (max-width: 600px) {
  .atp-backdrop { padding: 0; }
  .atp { max-height: 100%; height: 100%; border-radius: 0; }
  .atp-head, .atp-body { padding-left: 16px; padding-right: 16px; }
  .atp-split { grid-template-columns: 52px 1fr 52px; gap: 8px; }
  .atp-pick { flex-direction: column; align-items: stretch; gap: 4px; }
}
</style>
