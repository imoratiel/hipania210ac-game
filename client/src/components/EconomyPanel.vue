<template>
  <div class="eco">

    <!-- ── Ledger: treasury and holdings ─────────────────────── -->
    <div v-if="loadingSummary" class="eco-state">Consultando las cuentas del reino…</div>
    <div v-else-if="summaryError" class="eco-state eco-state-error">
      {{ summaryError }}
      <button type="button" class="eco-btn eco-btn-quiet" @click="fetchSummary">Reintentar</button>
    </div>
    <dl v-else class="eco-ledger">
      <div class="ledger-item ledger-treasury">
        <dt>Tesoro</dt>
        <dd class="ledger-value eco-gold">{{ fmt(playerGold) }}</dd>
        <dd class="ledger-note">oro disponible</dd>
      </div>
      <div class="ledger-item">
        <dt>Próxima recaudación</dt>
        <dd class="ledger-value eco-gold">≈ {{ fmt(nextCollection) }}</dd>
        <dd class="ledger-note">el día 10 de cada mes</dd>
      </div>
      <div class="ledger-item">
        <dt>Oro en los territorios</dt>
        <dd class="ledger-value">{{ fmt(summary.total_gold) }}</dd>
        <dd class="ledger-note">base de los impuestos</dd>
      </div>
      <div class="ledger-item">
        <dt>Comida almacenada</dt>
        <dd class="ledger-value">{{ fmt(summary.total_food) }}</dd>
      </div>
      <div class="ledger-item">
        <dt>Población</dt>
        <dd class="ledger-value">{{ fmt(summary.total_population) }}</dd>
        <dd class="ledger-note">en {{ fmt(summary.fief_count) }} {{ summary.fief_count === 1 ? 'territorio' : 'territorios' }}</dd>
      </div>
    </dl>

    <div class="eco-body">

      <!-- ── Comarcas: one tax rate each ─────────────────────── -->
      <section class="eco-divisions" aria-labelledby="eco-divisions-title">
        <div class="eco-section-head">
          <h2 id="eco-divisions-title" class="eco-section-title">Comarcas</h2>
          <p class="eco-section-text">
            Cada comarca cobra su propia tasa sobre el oro guardado en sus territorios.
          </p>
        </div>

        <div v-if="loadingDivisions" class="eco-state">Cargando comarcas…</div>
        <div v-else-if="divisionsError" class="eco-state eco-state-error">
          {{ divisionsError }}
          <button type="button" class="eco-btn eco-btn-quiet" @click="fetchDivisions">Reintentar</button>
        </div>
        <div v-else-if="divisions.length === 0" class="eco-state">
          Aún no has proclamado ninguna comarca, así que tus territorios no pagan impuestos.
          Proclama una desde el mapa para empezar a recaudar.
        </div>

        <ul v-else class="division-list">
          <li v-for="div in divisions" :key="div.id" class="division">
            <div class="division-id">
              <h3 class="division-name">{{ div.name }}</h3>
              <p class="division-kind">{{ div.territory_name }}</p>
            </div>

            <dl class="division-stats">
              <div><dt>Territorios</dt><dd>{{ fmt(div.fief_count) }}</dd></div>
              <div><dt>Población</dt><dd>{{ fmt(div.total_population) }}</dd></div>
              <div><dt>Oro</dt><dd class="eco-gold">{{ fmt(div.total_gold) }}</dd></div>
              <div><dt>Comida</dt><dd>{{ fmt(div.total_food) }}</dd></div>
            </dl>

            <div class="division-tax">
              <TaxRateControl
                :model-value="rateOf(div)"
                :label="taxLabelFor(div.rank_culture_id)"
                :disabled="!!divTaxSaving[div.id]"
                @update:model-value="(v) => { divTaxRates[div.id] = v; divTaxMsg[div.id] = null; }"
              />
              <div class="division-tax-foot">
                <span class="division-estimate">
                  ≈ <strong class="eco-gold">{{ fmt(estimateFor(div, rateOf(div))) }}</strong> de oro al mes
                </span>
                <button
                  v-if="rateOf(div) !== Number(div.tax_rate)"
                  type="button"
                  class="eco-btn"
                  :disabled="!!divTaxSaving[div.id]"
                  @click="saveDivisionTax(div)"
                >{{ divTaxSaving[div.id] ? 'Aplicando…' : `Aplicar ${rateOf(div)}%` }}</button>
                <span
                  v-else-if="divTaxMsg[div.id]"
                  class="eco-feedback"
                  :class="`eco-feedback-${divTaxMsg[div.id].type}`"
                  role="status"
                >{{ divTaxMsg[div.id].text }}</span>
              </div>
            </div>
          </li>
        </ul>

        <p v-if="untaxedFiefs > 0" class="eco-note">
          {{ fmt(untaxedFiefs) }} {{ untaxedFiefs === 1 ? 'territorio no pertenece' : 'territorios no pertenecen' }}
          a ninguna comarca y no {{ untaxedFiefs === 1 ? 'paga' : 'pagan' }} impuestos.
        </p>
      </section>

      <!-- ── Edicts: realm-wide decisions ────────────────────── -->
      <aside class="eco-edicts" aria-labelledby="eco-edicts-title">
        <h2 id="eco-edicts-title" class="eco-section-title">Edictos</h2>

        <section class="edict">
          <h3 class="edict-title">Edicto fiscal</h3>
          <p class="edict-text">
            Fija la misma tasa en todas las comarcas. También marca la felicidad de los
            territorios que no pertenecen a ninguna.
          </p>
          <TaxRateControl
            v-model="localTaxRate"
            label="Tasa para todo el reino"
            :disabled="savingTax || loadingSummary"
          />
          <div class="edict-foot">
            <button type="button" class="eco-btn" :disabled="savingTax || !isDirtyTax" @click="saveTax">
              {{ savingTax ? 'Emitiendo…' : 'Emitir edicto fiscal' }}
            </button>
            <span v-if="saveOkTax" class="eco-feedback eco-feedback-success" role="status">Edicto emitido</span>
            <span v-if="saveErrTax" class="eco-feedback eco-feedback-error" role="alert">{{ saveErrTax }}</span>
          </div>
        </section>

        <section class="edict">
          <h3 class="edict-title">{{ titheLabel }}</h3>
          <p class="edict-text">
            El día 10 de cada mes, el 10% de la comida de cada territorio pasa a la capital de
            su comarca o, si no tiene, a tu capital.
          </p>
          <label class="edict-switch">
            <input
              v-model="localTitheActive"
              type="checkbox"
              role="switch"
              class="edict-switch-input"
              :disabled="savingTithe || loadingSummary"
            />
            <span class="edict-switch-track" aria-hidden="true"><span class="edict-switch-thumb"></span></span>
            <span class="edict-switch-label">{{ localTitheActive ? 'Activo' : 'Inactivo' }}</span>
          </label>
          <div class="edict-foot">
            <button type="button" class="eco-btn" :disabled="savingTithe || !isDirtyTithe" @click="saveTithe">
              {{ savingTithe ? 'Emitiendo…' : !isDirtyTithe ? 'Emitir edicto' : localTitheActive ? 'Emitir edicto: activar' : 'Emitir edicto: suspender' }}
            </button>
            <span v-if="saveOkTithe" class="eco-feedback eco-feedback-success" role="status">Edicto emitido</span>
            <span v-if="saveErrTithe" class="eco-feedback eco-feedback-error" role="alert">{{ saveErrTithe }}</span>
          </div>
        </section>
      </aside>

    </div>
  </div>
</template>

<script setup>
import { ref, computed, reactive, onMounted, watch } from 'vue';
import { getEconomySummary, updateEconomySettings, getPlayerDivisions, updateDivisionTax } from '../services/mapApi.js';
import { getTaxLabel, getTitheLabel } from '../utils/culturalLabels.js';
import TaxRateControl from './TaxRateControl.vue';

const props = defineProps({
  playerCultureId: { type: Number, default: null },
});
defineEmits(['close', 'gold-updated']);

const taxLabelFor = (cultureId) => getTaxLabel(cultureId);
const titheLabel  = computed(() => getTitheLabel(props.playerCultureId));

// ── Summary state ─────────────────────────────────────────
const loadingSummary = ref(true);
const summaryError   = ref('');
const summary = ref({
  fief_count: 0,
  total_food: 0, total_wood: 0, total_stone: 0,
  total_iron: 0, total_gold: 0, total_population: 0,
});
const playerGold = ref(0);

const serverTitheActive = ref(false);
const localTitheActive  = ref(false);
const serverTaxRate     = ref(10);
const localTaxRate      = ref(10);

const savingTax    = ref(false);
const saveOkTax    = ref(false);
const saveErrTax   = ref('');
const savingTithe  = ref(false);
const saveOkTithe  = ref(false);
const saveErrTithe = ref('');

// ── Divisions state ───────────────────────────────────────
const loadingDivisions = ref(true);
const divisionsError   = ref('');
const divisions        = ref([]);

// Per-division pending rate, saving flag and feedback: { [id]: … }
const divTaxRates  = reactive({});
const divTaxSaving = reactive({});
const divTaxMsg    = reactive({});

// ── Computed ──────────────────────────────────────────────
const isDirtyTax   = computed(() => localTaxRate.value !== serverTaxRate.value);
const isDirtyTithe = computed(() => localTitheActive.value !== serverTitheActive.value);

const rateOf = (div) => Number(divTaxRates[div.id] ?? div.tax_rate);

// Same rounding as tax_collector: floor per territory, so this is an upper estimate
const estimateFor = (div, rate) => Math.floor((Number(div.total_gold) || 0) * rate / 100);

/** Expected gold on the next collection with the rates already in force */
const nextCollection = computed(() =>
  divisions.value.reduce((sum, d) => sum + estimateFor(d, Number(d.tax_rate)), 0));

/** Territories outside any comarca pay no tax */
const untaxedFiefs = computed(() => {
  if (loadingSummary.value || loadingDivisions.value) return 0;
  const inDivisions = divisions.value.reduce((sum, d) => sum + (Number(d.fief_count) || 0), 0);
  return Math.max(0, (Number(summary.value.fief_count) || 0) - inDivisions);
});

// ── Helpers ───────────────────────────────────────────────
// Group thousands also in 4-digit figures so columns read alike (9.800 next to 125.430)
const fmt = (n) => Number(n ?? 0).toLocaleString('es-ES', { useGrouping: 'always' });

// ── Methods ───────────────────────────────────────────────
async function fetchSummary() {
  loadingSummary.value = true;
  summaryError.value   = '';
  try {
    const data = await getEconomySummary();
    if (data.success) {
      summary.value           = data.summary;
      playerGold.value        = data.player_gold ?? 0;
      serverTitheActive.value = data.settings.tithe_active;
      localTitheActive.value  = data.settings.tithe_active;
      serverTaxRate.value     = data.settings.tax_rate ?? 10;
      localTaxRate.value      = data.settings.tax_rate ?? 10;
    } else {
      summaryError.value = data.message || 'Error al cargar las cuentas';
    }
  } catch (err) {
    summaryError.value = err?.response?.data?.message || 'Error de conexión';
  } finally {
    loadingSummary.value = false;
  }
}

async function fetchDivisions() {
  loadingDivisions.value = true;
  divisionsError.value   = '';
  try {
    const data = await getPlayerDivisions();
    if (data.success) {
      divisions.value = data.divisions ?? [];
    } else {
      divisionsError.value = data.message || 'Error al cargar comarcas';
    }
  } catch (err) {
    divisionsError.value = err?.response?.data?.message || 'Error de conexión';
  } finally {
    loadingDivisions.value = false;
  }
}

async function saveDivisionTax(div) {
  const rate = rateOf(div);
  divTaxSaving[div.id] = true;
  divTaxMsg[div.id]    = null;
  try {
    await updateDivisionTax(div.id, rate);
    div.tax_rate      = rate;
    divTaxMsg[div.id] = { type: 'success', text: `Tasa aplicada: ${rate}%` };
    setTimeout(() => { divTaxMsg[div.id] = null; }, 2500);
  } catch (err) {
    divTaxMsg[div.id] = { type: 'error', text: err?.response?.data?.message || 'No se pudo aplicar la tasa' };
  } finally {
    divTaxSaving[div.id] = false;
  }
}

async function saveTax() {
  if (!isDirtyTax.value || savingTax.value) return;
  savingTax.value  = true;
  saveOkTax.value  = false;
  saveErrTax.value = '';
  try {
    const data = await updateEconomySettings({ tax_rate: localTaxRate.value });
    if (data.success) {
      serverTaxRate.value = localTaxRate.value;
      // The server applies the rate to every comarca: mirror it here
      divisions.value.forEach(div => {
        div.tax_rate = localTaxRate.value;
        delete divTaxRates[div.id];
      });
      saveOkTax.value = true;
      setTimeout(() => { saveOkTax.value = false; }, 2500);
    } else {
      saveErrTax.value = data.message || 'No se pudo emitir el edicto';
    }
  } catch (err) {
    saveErrTax.value = err?.response?.data?.message || 'Error de conexión';
  } finally {
    savingTax.value = false;
  }
}

async function saveTithe() {
  if (!isDirtyTithe.value || savingTithe.value) return;
  savingTithe.value  = true;
  saveOkTithe.value  = false;
  saveErrTithe.value = '';
  try {
    const data = await updateEconomySettings({ tithe_active: localTitheActive.value });
    if (data.success) {
      serverTitheActive.value = localTitheActive.value;
      saveOkTithe.value = true;
      setTimeout(() => { saveOkTithe.value = false; }, 2500);
    } else {
      saveErrTithe.value = data.message || 'No se pudo emitir el edicto';
    }
  } catch (err) {
    saveErrTithe.value = err?.response?.data?.message || 'Error de conexión';
  } finally {
    savingTithe.value = false;
  }
}

watch(localTitheActive, () => { saveOkTithe.value = false; saveErrTithe.value = ''; });
watch(localTaxRate,     () => { saveOkTax.value   = false; saveErrTax.value = ''; });

onMounted(() => {
  fetchSummary();
  fetchDivisions();
});
</script>

<style scoped>
.eco {
  display: flex;
  flex-direction: column;
  gap: 24px;
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  padding-right: 4px;
  color: var(--bone);
  font-family: var(--font-text);
}

.eco-gold { color: var(--gold); }

/* ── Ledger ───────────────────────────────────────────────── */
.eco-ledger {
  display: grid;
  grid-template-columns: 1.3fr repeat(4, 1fr);
  margin: 0;
  background: var(--umbra);
  border: 1px solid var(--umbra-line);
  border-radius: 4px;
}
.ledger-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 16px 20px;
  min-width: 0;
}
.ledger-item + .ledger-item { border-left: 1px solid var(--umbra-line); }
.ledger-item dt { font-size: 0.9rem; color: var(--stone); }
.ledger-item dd { margin: 0; }
.ledger-value {
  font-size: 1.5rem;
  font-weight: 700;
  line-height: 1.2;
  color: var(--bone);
  font-variant-numeric: tabular-nums;
}
.ledger-treasury .ledger-value { font-size: 2rem; }
.ledger-note { font-size: 0.85rem; color: var(--stone); }

/* ── Body: comarcas + edicts ─────────────────────────────── */
.eco-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: 28px;
  align-items: start;
}

.eco-section-head { margin-bottom: 14px; }
.eco-section-title {
  margin: 0 0 4px;
  font-family: var(--font-text);
  font-size: 1.2rem;
  font-weight: 700;
  color: var(--bone);
}
.eco-section-text { margin: 0; font-size: 0.95rem; color: var(--stone); max-width: 64ch; }

.eco-state {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 18px 20px;
  border: 1px dashed var(--umbra-line);
  border-radius: 4px;
  color: var(--stone);
  line-height: 1.5;
}
.eco-state-error { color: var(--minium-text); border-style: solid; }

/* ── Comarca rows ─────────────────────────────────────────── */
.division-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.division {
  display: grid;
  grid-template-columns: minmax(140px, 1fr) minmax(0, 1.6fr) minmax(220px, 1.3fr);
  gap: 20px;
  align-items: center;
  padding: 16px 20px;
  background: var(--umbra);
  border: 1px solid var(--umbra-line);
  border-radius: 4px;
}
.division-name {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.05rem;
  font-weight: 600;
  color: var(--bone);
  overflow-wrap: anywhere;
}
.division-kind { margin: 2px 0 0; font-size: 0.88rem; color: var(--stone); }

.division-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px 16px;
  margin: 0;
}
.division-stats dt { font-size: 0.82rem; color: var(--stone); }
.division-stats dd {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.division-tax-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 34px;
  margin-top: 6px;
}
.division-estimate { font-size: 0.9rem; color: var(--stone); }

.eco-note {
  margin: 14px 0 0;
  font-size: 0.92rem;
  color: var(--stone);
}

/* ── Edicts ───────────────────────────────────────────────── */
.eco-edicts {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.eco-edicts > .eco-section-title { margin-bottom: 2px; }
.edict {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px;
  background: var(--umbra);
  border: 1px solid var(--umbra-line);
  border-radius: 4px;
}
.edict-title {
  margin: 0;
  font-family: var(--font-text);
  font-size: 1.02rem;
  font-weight: 700;
  color: var(--bone);
}
.edict-text { margin: 0; font-size: 0.9rem; line-height: 1.45; color: var(--stone); }
.edict-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }

/* Switch: a real checkbox, styled */
.edict-switch {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  width: fit-content;
}
.edict-switch-input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
}
.edict-switch-track {
  position: relative;
  width: 40px;
  height: 22px;
  border-radius: 11px;
  background: var(--umbra-line);
  transition: background 0.15s;
}
.edict-switch-thumb {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--bone);
  transition: transform 0.15s;
}
.edict-switch-input:checked + .edict-switch-track { background: var(--verdigris); }
.edict-switch-input:checked + .edict-switch-track .edict-switch-thumb { transform: translateX(18px); }
.edict-switch-input:focus-visible + .edict-switch-track { outline: 2px solid var(--bronze-light); outline-offset: 2px; }
.edict-switch-input:disabled + .edict-switch-track { opacity: 0.5; }
.edict-switch-label { font-size: 0.95rem; color: var(--bone); }

/* ── Buttons and feedback ─────────────────────────────────── */
.eco-btn {
  padding: 7px 16px;
  background: var(--bronze);
  border: 1px solid var(--bronze);
  border-radius: 3px;
  color: var(--umbra-deep);
  font-family: var(--font-text);
  font-size: 0.92rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s;
}
.eco-btn:hover:not(:disabled) { background: var(--bronze-light); border-color: var(--bronze-light); }
.eco-btn:disabled {
  background: transparent;
  border-color: var(--umbra-line);
  color: var(--stone);
  cursor: not-allowed;
}
.eco-btn-quiet {
  background: transparent;
  color: var(--bronze-light);
  border-color: var(--umbra-line);
}

.eco-feedback { font-size: 0.9rem; }
.eco-feedback-success { color: var(--verdigris-text); }
.eco-feedback-error   { color: var(--minium-text); }

/* ── Responsive ───────────────────────────────────────────── */
@media (max-width: 1180px) {
  .division { grid-template-columns: minmax(0, 1fr) minmax(220px, 1fr); }
  .division-id { grid-column: 1 / -1; }
}
@media (max-width: 980px) {
  .eco-ledger { grid-template-columns: repeat(3, 1fr); }
  .ledger-item + .ledger-item { border-left: 0; }
  .ledger-item { border-bottom: 1px solid var(--umbra-line); }
  .ledger-treasury { grid-column: 1 / -1; }
  .eco-body { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .eco { gap: 16px; overflow-y: visible; height: auto; }
  .eco-ledger { grid-template-columns: repeat(2, 1fr); }
  .ledger-item { padding: 12px 14px; }
  .ledger-value { font-size: 1.2rem; }
  .ledger-treasury .ledger-value { font-size: 1.6rem; }
  .division { grid-template-columns: 1fr; gap: 14px; padding: 14px; }
  .division-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
