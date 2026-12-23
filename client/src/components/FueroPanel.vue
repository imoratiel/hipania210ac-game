<template>
  <div class="fro-overlay" @click.self="$emit('close')">
    <div class="fro" role="dialog" aria-modal="true" aria-labelledby="fro-title">

      <header class="fro-head">
        <div>
          <h2 id="fro-title" class="fro-title">Edictos</h2>
          <p class="fro-sub">{{ fiefName || formatCell(h3_index) }}</p>
        </div>
        <button type="button" class="fro-close" @click="$emit('close')" aria-label="Cerrar" v-html="iconSvg('close', 18)"></button>
      </header>

      <div class="fro-body">
        <p v-if="loading" class="fro-state">Consultando los registros del territorio…</p>

        <div v-else-if="error" class="fro-state fro-state--err">
          <p>{{ error }}</p>
          <button type="button" class="fro-btn fro-btn--quiet fro-btn--sm" @click="fetchLaws">Reintentar</button>
        </div>

        <!-- A: the fief already belongs to a division -->
        <template v-else-if="lawsData && lawsData.has_division">
          <p v-if="resultMsg && resultMsg.type === 'success'" class="fro-msg is-ok fro-msg--banner" role="status">
            {{ resultMsg.text }} Lo tienes también en tus notificaciones.
          </p>
          <section class="fro-card">
            <span class="fro-rank">{{ lawsData.division.rank.territory_name }}</span>
            <h3 class="fro-name">{{ lawsData.division.name }}</h3>
            <dl class="fro-facts">
              <div><dt>Título</dt><dd>{{ lawsData.division.rank.title_male }}</dd></div>
              <div><dt>Capital</dt><dd>{{ formatCell(lawsData.division.capital_h3) }}</dd></div>
              <div><dt>Territorios</dt><dd>{{ lawsData.division.fief_count }} de {{ lawsData.division.rank.max_fiefs_limit }}</dd></div>
            </dl>
          </section>

          <section class="fro-section">
            <div class="fro-tax-head">
              <label for="fro-tax" class="fro-label">{{ taxLabel }} de la comarca</label>
              <span class="fro-tax-value">{{ divisionTaxRate }}%</span>
            </div>
            <input id="fro-tax" v-model.number="divisionTaxRate" type="range" min="1" max="15" step="1" class="fro-range" :style="{ '--fill': taxFill }" />
            <div class="fro-range-ends"><span>1%</span><span>15%</span></div>
            <div class="fro-row">
              <button type="button" class="fro-btn fro-btn--primary" :disabled="taxSaving" @click="saveTax">
                {{ taxSaving ? 'Guardando…' : `Guardar ${taxLabel.toLowerCase()}` }}
              </button>
              <p v-if="taxMsg" class="fro-msg" :class="taxMsg.type === 'error' ? 'is-err' : 'is-ok'" role="status">{{ taxMsg.text }}</p>
            </div>
          </section>

          <p class="fro-note">Este territorio forma parte de <strong>{{ lawsData.division.name }}</strong> y se rige por los edictos que proclamó su señor.</p>
          <p class="fro-note">En una comarca cada territorio puede aportar hasta <strong>400 reclutas</strong> (200 si está suelto) y la felicidad sube un <strong>10%</strong>.</p>
        </template>

        <!-- B: free fief, a division can be founded -->
        <template v-else-if="lawsData && !lawsData.has_division">
          <p v-if="!lawsData.can_found" class="fro-note fro-note--warn">
            Para fundar el rango de {{ lawsData.rank.territory_name }} hacen falta
            <strong>{{ lawsData.rank.min_fiefs_required }} territorios contiguos</strong> que no estén ya en una comarca.
            Ahora tienes {{ lawsData.contiguous_fiefs.length }}, marcados en el mapa: te faltan
            <strong>{{ lawsData.rank.min_fiefs_required - lawsData.contiguous_fiefs.length }}</strong>.
            Conquista o coloniza feudos que toquen la zona marcada.
          </p>

          <template v-else>
            <section class="fro-card">
              <span class="fro-rank">{{ lawsData.rank.territory_name }} por proclamar</span>
              <h3 class="fro-name">{{ customName || lawsData.suggested_name }}</h3>
              <p class="fro-card-note">
                Ahora serás {{ nobleArticle }} {{ nobleTitle }} {{ nameGenitivo }}.
                Tendrá <strong>{{ selectedFiefs.size }} territorios</strong>, marcados en el mapa (máximo {{ lawsData.rank.max_fiefs_limit }}).
              </p>
            </section>

            <div class="fro-section">
              <label for="fro-name" class="fro-label">Nombre</label>
              <div class="fro-row">
                <input id="fro-name" v-model="customName" type="text" maxlength="100" class="fro-input"
                  placeholder="Nombre" @blur="refreshProposedName" />
                <button type="button" class="fro-btn fro-btn--quiet" :disabled="nameProposing" @click="refreshProposedName">
                  {{ nameProposing ? 'Comprobando…' : 'Comprobar nombre' }}
                </button>
              </div>
            </div>

            <p v-if="selectedFiefs.size < lawsData.rank.min_fiefs_required" class="fro-msg is-err">
              Faltan territorios contiguos: tienes {{ selectedFiefs.size }} de {{ lawsData.rank.min_fiefs_required }}.
            </p>
            <p v-if="resultMsg" class="fro-msg" :class="resultMsg.type === 'error' ? 'is-err' : 'is-ok'" role="status">{{ resultMsg.text }}</p>

            <p class="fro-note">Crear una comarca sube el límite de reclutamiento de cada territorio de <strong>200 a 400</strong> y la felicidad un <strong>10%</strong>.</p>

            <div class="fro-foot">
              <button type="button" class="fro-btn fro-btn--primary" :disabled="proclaiming || selectedFiefs.size < lawsData.rank.min_fiefs_required" @click="proclaim">
                {{ proclaiming ? 'Proclamando…' : `Proclamar ${customName.trim() || lawsData.suggested_name}` }}
              </button>
            </div>
          </template>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { getTerritoryLaws, proclaimDivision, proposeDivisionName, updateDivisionTax } from '@/services/mapApi.js';
import { getTaxLabel } from '@/utils/culturalLabels.js';
import { cellToLatLng } from 'h3-js';
import { iconSvg } from '../utils/icons.js';

const props = defineProps({
  h3_index: { type: String, required: true },
  fiefName: { type: String, default: '' },
  gender:   { type: String, default: 'M' },
});

const emit = defineEmits(['close', 'highlight-fiefs', 'clear-highlights', 'division-proclaimed']);

const loading = ref(true);
const error = ref(null);
const lawsData = ref(null);
const selectedFiefs = ref(new Set());
const proclaiming = ref(false);
const resultMsg = ref(null);
const customName = ref('');
const nameProposing = ref(false);
const divisionTaxRate = ref(10);
const taxSaving = ref(false);
const taxMsg = ref(null);

/** H3 cell → "44.39° N, 4.41° W" */
function formatCell(h3) {
  try {
    const [lat, lng] = cellToLatLng(h3);
    return `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(2)}° ${lng >= 0 ? 'E' : 'O'}`;
  } catch { return h3; }
}
const taxFill = computed(() => `${((divisionTaxRate.value - 1) / 14) * 100}%`);

// ─── Computed ─────────────────────────────────────────────────────────────────

// Título nobiliario según género: "Señor" / "Señora"
const nobleTitle = computed(() => {
  const rank = lawsData.value?.rank;
  if (!rank) return '';
  return props.gender === 'F' ? rank.title_female : rank.title_male;
});

// Artículo según género: "el" / "la"
const nobleArticle = computed(() => props.gender === 'F' ? 'la' : 'el');

// Denominación cultural del impuesto según la cultura del señorío activo
const taxLabel = computed(() => {
  const cultureId = lawsData.value?.division?.rank?.culture_id
    ?? lawsData.value?.rank?.culture_id;
  return getTaxLabel(cultureId);
});

// Genitivo: "de los Llanos" (extrae la parte tras el territory_name)
const nameGenitivo = computed(() => {
  const suggested = lawsData.value?.suggested_name ?? '';
  const prefix    = (lawsData.value?.rank?.territory_name ?? '') + ' ';
  return suggested.startsWith(prefix) ? suggested.slice(prefix.length) : suggested;
});

// ─── Fetch ────────────────────────────────────────────────────────────────────

async function fetchLaws(opts) {
  loading.value = true;
  error.value = null;
  lawsData.value = null;
  // After a proclamation the success message must survive the reload
  if (opts?.keepResult !== true) resultMsg.value = null;

  try {
    const data = await getTerritoryLaws(props.h3_index);
    lawsData.value = data;

    if (data.has_division) {
      divisionTaxRate.value = data.division.tax_rate ?? 10;
    }
    // Auto-select all contiguous fiefs if case B
    if (!data.has_division && data.can_found) {
      selectedFiefs.value = new Set(data.contiguous_fiefs);
      customName.value = data.suggested_name ?? '';
      emitHighlights();
    } else if (!data.has_division && data.contiguous_fiefs?.length) {
      // Not enough yet: still show which fiefs count, so the player sees where to grow
      emit('highlight-fiefs', data.contiguous_fiefs);
    }
  } catch (err) {
    error.value = err?.response?.data?.message || 'No se pudieron consultar los registros del territorio.';
  } finally {
    loading.value = false;
  }
}

// ─── Highlights ───────────────────────────────────────────────────────────────

function emitHighlights() {
  emit('highlight-fiefs', Array.from(selectedFiefs.value));
}

// ─── Tax rate (Case A) ────────────────────────────────────────────────────────

async function saveTax() {
  taxSaving.value = true;
  taxMsg.value = null;
  try {
    await updateDivisionTax(lawsData.value.division.id, divisionTaxRate.value);
    taxMsg.value = { type: 'success', text: `Guardado: ${divisionTaxRate.value}% desde la próxima recaudación.` };
  } catch (err) {
    taxMsg.value = { type: 'error', text: err?.response?.data?.message || 'No se pudo guardar la tasa.' };
  } finally {
    taxSaving.value = false;
  }
}

// ─── Name proposal ────────────────────────────────────────────────────────────

async function refreshProposedName() {
  const base = customName.value.trim();
  if (!base) return;
  nameProposing.value = true;
  try {
    const data = await proposeDivisionName(base);
    customName.value = data.name;
  } catch (_) {
    // silencioso — el backend resolverá en proclaim
  } finally {
    nameProposing.value = false;
  }
}

// ─── Proclaim ─────────────────────────────────────────────────────────────────

async function proclaim() {
  if (selectedFiefs.value.size < (lawsData.value?.rank?.min_fiefs_required ?? 1)) return;

  proclaiming.value = true;
  resultMsg.value = null;

  try {
    const data = await proclaimDivision({
      capital_h3: props.h3_index,
      fiefs: Array.from(selectedFiefs.value),
      name: customName.value.trim() || undefined,
    });

    let text = `${data.division.name} queda proclamado con ${data.division.fief_count} territorios.`;
    if (data.name_changed) {
      text += ` El nombre «${data.original_name}» ya existía, así que se le ha dado «${data.division.name}».`;
    }

    resultMsg.value = { type: 'success', text };
    emit('division-proclaimed', data.division);
    fetchLaws({ keepResult: true });
  } catch (err) {
    resultMsg.value = {
      type: 'error',
      text: err?.response?.data?.message || 'No se pudo proclamar la comarca.',
    };
  } finally {
    proclaiming.value = false;
  }
}

// ─── Lifecycle ────────────────────────────────────────────────────────────────

function onKeydown(e) {
  if (e.key === 'Escape') emit('close');
}

onMounted(() => {
  fetchLaws();
  window.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  emit('clear-highlights');
});
</script>

<style scoped>
/* Light scrim: the fiefs of the new division are highlighted on the map behind */
.fro-overlay {
  position: fixed; inset: 0; z-index: 3000;
  display: flex; align-items: center; justify-content: center;
  padding: 24px; background: rgba(20, 15, 11, 0.4);
}
.fro {
  display: flex; flex-direction: column; width: 100%; max-width: 560px; max-height: min(88vh, 820px);
  background: var(--umbra); border: 1px solid var(--umbra-line); border-top: 3px solid var(--minium); border-radius: 4px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6);
  font-family: var(--font-text); color: var(--bone); font-variant-numeric: lining-nums;
}
.fro-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding: 18px 22px 14px; border-bottom: 1px solid var(--umbra-line); }
.fro-title { margin: 0; font-family: var(--font-display); font-size: 1.3rem; font-weight: 600; color: var(--bone); }
.fro-sub { margin: 2px 0 0; color: var(--stone); }
.fro-close {
  display: grid; place-items: center; width: 34px; height: 34px; flex-shrink: 0; padding: 0;
  background: none; border: 1px solid var(--umbra-line); border-radius: 3px; color: var(--stone); cursor: pointer;
}
.fro-close:hover { color: var(--bone); border-color: var(--bronze); }
.fro-body { padding: 16px 22px 22px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; }
.fro-state { margin: 0; padding: 14px 16px; border: 1px dashed var(--umbra-line); border-radius: 4px; color: var(--stone); }
.fro-state--err { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; color: var(--minium-text); border-color: var(--minium); }
.fro-state--err p { margin: 0; }

.fro-card { display: flex; flex-direction: column; gap: 6px; padding: 14px 16px; background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-left: 3px solid var(--minium); border-radius: 3px; }
.fro-rank { color: var(--minium-text); font-size: 0.9rem; font-weight: 700; }
.fro-name { margin: 0; font-family: var(--font-display); font-size: 1.35rem; font-weight: 600; line-height: 1.2; color: var(--bone); }
.fro-card-note { margin: 0; color: var(--stone); line-height: 1.5; }
.fro-card-note strong { color: var(--bone); }
.fro-facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin: 6px 0 0; }
.fro-facts dt { font-size: 0.86rem; color: var(--stone); }
.fro-facts dd { margin: 0; font-weight: 700; }

.fro-section { display: flex; flex-direction: column; gap: 8px; }
.fro-label { font-weight: 700; color: var(--bone); }
.fro-tax-head { display: flex; justify-content: space-between; align-items: baseline; }
.fro-tax-value { font-size: 1.4rem; font-weight: 700; color: var(--gold); font-variant-numeric: tabular-nums; }
.fro-range {
  -webkit-appearance: none; appearance: none; width: 100%; height: 6px; margin: 6px 0 0; border-radius: 3px; cursor: pointer;
  background: linear-gradient(to right, var(--bronze) 0 var(--fill), var(--umbra-deep) var(--fill) 100%);
}
.fro-range::-webkit-slider-thumb { -webkit-appearance: none; width: 18px; height: 18px; border-radius: 50%; background: var(--bone); border: 2px solid var(--umbra-deep); box-shadow: 0 0 0 1px var(--umbra-line); }
.fro-range::-moz-range-thumb { width: 16px; height: 16px; border-radius: 50%; background: var(--bone); border: 2px solid var(--umbra-deep); }
.fro-range:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 4px; }
.fro-range-ends { display: flex; justify-content: space-between; font-size: 0.84rem; color: var(--stone); }
.fro-range-ends span { color: var(--stone); }

.fro-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.fro-input {
  flex: 1; min-width: 180px; padding: 8px 12px; background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 3px;
  font-family: var(--font-text); font-size: 1rem; color: var(--bone);
}
.fro-input:focus { outline: 2px solid var(--bronze); outline-offset: 1px; border-color: var(--bronze); }

.fro-note { margin: 0; padding: 10px 14px; background: var(--umbra-deep); border-left: 3px solid var(--umbra-line); color: var(--stone); line-height: 1.5; }
.fro-note strong { color: var(--bone); }
.fro-note--warn { border-left-color: var(--bronze); }
.fro-msg { margin: 0; }
.fro-msg.is-ok { color: var(--verdigris-text); }
.fro-msg.is-err { color: var(--minium-text); }
.fro-msg--banner { padding: 12px 14px; border: 1px solid var(--verdigris-text); border-radius: 6px; background: rgba(79, 143, 127, 0.12); color: var(--bone); }
.fro-foot { display: flex; justify-content: flex-end; }

.fro-btn {
  display: inline-flex; align-items: center; justify-content: center; padding: 8px 16px;
  background: none; border: 1px solid var(--bronze); border-radius: 3px; cursor: pointer; white-space: nowrap;
  font-family: var(--font-text); font-size: 0.95rem; font-weight: 700; color: var(--bronze-light);
}
.fro-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.fro-btn--sm { padding: 4px 10px; font-size: 0.88rem; }
.fro-btn--primary { background: var(--bronze); color: var(--umbra-deep); }
.fro-btn--primary:hover:not(:disabled) { background: var(--bronze-light); }
.fro-btn--quiet { border-color: var(--umbra-line); color: var(--stone); font-weight: 500; }
.fro-btn--quiet:hover:not(:disabled) { color: var(--bone); border-color: var(--bronze); }
.fro-close:focus-visible, .fro-btn:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 2px; }

@media (max-width: 560px) {
  .fro-overlay { padding: 0; align-items: flex-end; }
  .fro { max-height: 80vh; border-radius: 4px 4px 0 0; }
  .fro-facts { grid-template-columns: 1fr 1fr; }
}
</style>
