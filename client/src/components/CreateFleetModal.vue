<template>
  <div class="cfm-backdrop" @click.self="$emit('cancel')">
    <div class="cfm" role="dialog" aria-modal="true" aria-labelledby="cfm-title">

      <header class="cfm-head">
        <div>
          <h2 id="cfm-title" class="cfm-title">Nueva flota</h2>
          <p class="cfm-sub">Elige cuántos barcos de cada tipo quieres botar en este puerto.</p>
        </div>
        <button type="button" ref="closeBtn" class="cfm-close" @click="$emit('cancel')" aria-label="Cerrar" v-html="iconSvg('close', 18)"></button>
      </header>

      <div class="cfm-body">
        <p v-if="loading" class="cfm-state">Cargando los barcos…</p>
        <p v-else-if="loadError" class="cfm-state cfm-state--err">{{ loadError }}</p>
        <p v-else-if="shipTypes.length === 0" class="cfm-state">Tu cultura todavía no puede construir barcos.</p>

        <ul v-else class="cfm-ships">
          <li v-for="st in shipTypes" :key="st.id" class="cfm-ship"
            :class="{ 'is-picked': (qty[st.id] || 0) > 0, 'is-unaffordable': playerGold < st.gold_cost }">
            <div class="cfm-ship-info">
              <div class="cfm-ship-head">
                <span class="cfm-ship-name">{{ st.name }}</span>
                <span class="cfm-tag" :class="st.category === 'transport' ? 'is-transport' : 'is-war'">
                  {{ st.category === 'transport' ? 'Transporte' : 'Guerra' }}
                </span>
              </div>
              <p v-if="st.description" class="cfm-ship-desc">{{ st.description }}</p>
              <p class="cfm-ship-stats">
                <template v-if="st.category === 'transport'">Lleva {{ formatNumber(st.transport_capacity) }} soldados</template>
                <template v-else>Ataque {{ st.attack }}, defensa {{ st.defense }}</template>
                · {{ st.speed }} casillas por turno
                · <span class="cfm-gold">{{ formatNumber(st.gold_cost) }} de oro</span> cada uno
              </p>
            </div>
            <div class="cfm-qty">
              <button type="button" class="cfm-step" @click="decQty(st.id)" :disabled="!(qty[st.id] > 0)" :aria-label="`Uno menos de ${st.name}`">−</button>
              <input v-model.number="qty[st.id]" type="number" min="0" max="99" class="cfm-input"
                :aria-label="`Cantidad de ${st.name}`" @input="clampQty(st.id)" />
              <button type="button" class="cfm-step" @click="incQty(st.id)" :aria-label="`Uno más de ${st.name}`">+</button>
            </div>
          </li>
        </ul>
      </div>

      <footer class="cfm-foot">
        <dl class="cfm-total">
          <div><dt>Tesoro</dt><dd class="cfm-gold">{{ formatNumber(playerGold) }}</dd></div>
          <div><dt>Coste</dt><dd :class="totalCost > playerGold ? 'cfm-over' : 'cfm-gold'">{{ formatNumber(totalCost) }}</dd></div>
        </dl>
        <div class="cfm-foot-actions">
          <p v-if="!canCreate && !loading && shipTypes.length > 0" class="cfm-hint">
            {{ totalCost > playerGold ? `Te faltan ${formatNumber(totalCost - playerGold)} de oro.` : 'Elige al menos un barco.' }}
          </p>
          <button type="button" class="cfm-btn cfm-btn--quiet" @click="$emit('cancel')">Cancelar</button>
          <button type="button" class="cfm-btn cfm-btn--primary" :disabled="acting || !canCreate" @click="confirm">
            {{ acting ? 'Botando…' : (totalShips > 0 ? `Botar ${totalShips} ${totalShips === 1 ? 'barco' : 'barcos'}` : 'Botar la flota') }}
          </button>
        </div>
      </footer>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue';
import { getShipTypes, createFleet } from '../services/mapApi.js';
import { iconSvg } from '../utils/icons.js';

const props = defineProps({
  h3Index:    { type: String,  required: true },
  playerGold: { type: Number,  default: 0 },
});

const emit = defineEmits(['confirm', 'cancel']);

const loading   = ref(true);
const acting    = ref(false);
const shipTypes = ref([]);
const qty       = ref({});
const loadError = ref('');
const closeBtn  = ref(null);

const onKey = (e) => { if (e.key === 'Escape') emit('cancel'); };
onUnmounted(() => window.removeEventListener('keydown', onKey));

onMounted(async () => {
  window.addEventListener('keydown', onKey);
  nextTick(() => closeBtn.value?.focus());
  try {
    const data = await getShipTypes();
    shipTypes.value = data.ship_types ?? data ?? [];
    shipTypes.value.forEach(st => { qty.value[st.id] = 0; });
  } catch (e) {
    console.error('Error cargando tipos de barco:', e);
    loadError.value = 'No se pudieron cargar los barcos. Cierra y vuelve a intentarlo.';
  } finally {
    loading.value = false;
  }
});

const totalCost = computed(() =>
  shipTypes.value.reduce((acc, st) => acc + st.gold_cost * (qty.value[st.id] || 0), 0)
);

const totalShips = computed(() =>
  shipTypes.value.reduce((acc, st) => acc + (qty.value[st.id] || 0), 0)
);

const canCreate = computed(() =>
  totalShips.value > 0 && totalCost.value <= props.playerGold
);

function incQty(id) { qty.value[id] = Math.min(99, (qty.value[id] || 0) + 1); }
function decQty(id) { qty.value[id] = Math.max(0,  (qty.value[id] || 0) - 1); }
function clampQty(id) {
  const v = qty.value[id];
  if (!v || v < 0) qty.value[id] = 0;
  else if (v > 99) qty.value[id] = 99;
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString('es-ES', { useGrouping: 'always' });
}

async function confirm() {
  if (!canCreate.value || acting.value) return;
  acting.value = true;
  try {
    const ships = shipTypes.value
      .filter(st => (qty.value[st.id] || 0) > 0)
      .map(st => ({ ship_type_id: st.id, quantity: qty.value[st.id] }));

    const result = await createFleet(props.h3Index, '', ships);
    emit('confirm', result);
  } catch (err) {
    const msg = err?.response?.data?.message || 'No se pudo crear la flota.';
    emit('confirm', { success: false, message: msg });
  } finally {
    acting.value = false;
  }
}
</script>

<style scoped>
.cfm-backdrop {
  position: fixed; inset: 0; z-index: 9600;
  display: flex; align-items: center; justify-content: center;
  padding: 24px; background: rgba(20, 15, 11, 0.72);
}
.cfm {
  display: flex; flex-direction: column; width: 100%; max-width: 640px; max-height: min(90vh, 860px);
  background: var(--umbra); border: 1px solid var(--umbra-line); border-top: 3px solid var(--verdigris); border-radius: 4px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6);
  font-family: var(--font-text); color: var(--bone); font-variant-numeric: lining-nums;
}
.cfm-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding: 18px 22px 14px; border-bottom: 1px solid var(--umbra-line); }
.cfm-title { margin: 0; font-family: var(--font-display); font-size: 1.3rem; font-weight: 600; color: var(--bone); }
.cfm-sub { margin: 4px 0 0; color: var(--stone); }
.cfm-close {
  display: grid; place-items: center; width: 34px; height: 34px; flex-shrink: 0; padding: 0;
  background: none; border: 1px solid var(--umbra-line); border-radius: 3px; color: var(--stone); cursor: pointer;
}
.cfm-close:hover { color: var(--bone); border-color: var(--bronze); }
.cfm-body { padding: 14px 22px; overflow-y: auto; }
.cfm-state { margin: 0; padding: 14px 16px; border: 1px dashed var(--umbra-line); border-radius: 4px; color: var(--stone); }
.cfm-state--err { color: var(--minium-text); border-color: var(--minium); }

.cfm-ships { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.cfm-ship {
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  padding: 12px 14px; background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-left: 3px solid var(--umbra-line); border-radius: 3px;
}
.cfm-ship.is-picked { border-left-color: var(--bronze); }
.cfm-ship.is-unaffordable { opacity: 0.6; }
.cfm-ship-info { min-width: 0; }
.cfm-ship-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.cfm-ship-name { font-family: var(--font-display); font-weight: 600; font-size: 1.05rem; color: var(--bone); }
.cfm-tag { padding: 0 9px; border: 1px solid var(--umbra-line); border-radius: 10px; font-size: 0.8rem; color: var(--stone); }
.cfm-tag.is-war { border-color: var(--minium); color: var(--minium-text); }
.cfm-tag.is-transport { border-color: var(--verdigris); color: var(--verdigris-text); }
.cfm-ship-desc { margin: 4px 0 0; color: var(--stone); font-size: 0.92rem; line-height: 1.45; }
.cfm-ship-stats { margin: 4px 0 0; font-size: 0.9rem; color: var(--stone); }
.cfm-gold { color: var(--gold); font-weight: 700; }
.cfm-over { color: var(--minium-text); font-weight: 700; }

.cfm-qty { display: flex; align-items: center; flex-shrink: 0; }
.cfm-step {
  width: 32px; height: 34px; padding: 0; background: var(--umbra); border: 1px solid var(--umbra-line); color: var(--bronze-light);
  font-size: 1.1rem; font-weight: 700; cursor: pointer;
}
.cfm-step:first-child { border-radius: 3px 0 0 3px; }
.cfm-step:last-child { border-radius: 0 3px 3px 0; }
.cfm-step:hover:not(:disabled) { background: var(--umbra-light); }
.cfm-step:disabled { color: var(--stone); opacity: 0.5; cursor: not-allowed; }
.cfm-input {
  width: 52px; height: 34px; padding: 0 4px; text-align: center; -moz-appearance: textfield;
  background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-left: 0; border-right: 0;
  font-family: var(--font-text); font-size: 1rem; font-weight: 700; color: var(--bone); font-variant-numeric: lining-nums tabular-nums;
}
.cfm-input::-webkit-outer-spin-button, .cfm-input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
.cfm-input:focus { outline: 2px solid var(--bronze); outline-offset: 0; }

.cfm-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
  padding: 14px 22px 18px; border-top: 1px solid var(--umbra-line);
}
.cfm-total { display: flex; gap: 22px; margin: 0; }
.cfm-total dt { font-size: 0.86rem; color: var(--stone); }
.cfm-total dd { margin: 0; font-size: 1.2rem; font-variant-numeric: tabular-nums; }
.cfm-foot-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.cfm-hint { margin: 0 6px 0 0; color: var(--stone); font-size: 0.92rem; }
.cfm-btn {
  display: inline-flex; align-items: center; justify-content: center; padding: 8px 16px;
  background: none; border: 1px solid var(--bronze); border-radius: 3px; cursor: pointer; white-space: nowrap;
  font-family: var(--font-text); font-size: 0.95rem; font-weight: 700; color: var(--bronze-light);
}
.cfm-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.cfm-btn--primary { background: var(--bronze); color: var(--umbra-deep); }
.cfm-btn--primary:hover:not(:disabled) { background: var(--bronze-light); }
.cfm-btn--quiet { border-color: var(--umbra-line); color: var(--stone); font-weight: 500; }
.cfm-btn--quiet:hover:not(:disabled) { color: var(--bone); border-color: var(--bronze); }
.cfm-close:focus-visible, .cfm-btn:focus-visible, .cfm-step:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 2px; }

@media (max-width: 560px) {
  .cfm-backdrop { padding: 0; }
  .cfm { max-height: 100%; height: 100%; border-radius: 0; }
  .cfm-ship { flex-direction: column; align-items: stretch; }
  .cfm-qty { align-self: flex-end; }
}
</style>
