<template>
  <div class="ord">
    <p v-if="loading" class="ord-empty">Consultando a tus capataces…</p>

    <p v-else-if="totalCount === 0" class="ord-empty">
      No tienes obras en curso. Las construcciones, demoliciones y destrucciones de puentes que ordenes aparecerán aquí hasta que terminen.
    </p>

    <template v-else>
      <section v-for="group in groups" :key="group.type" class="ord-group" :class="`ord-${group.type}`">
        <h4 class="ord-group-title">{{ group.title }} <span class="ord-count">{{ group.items.length }}</span></h4>
        <ul class="ord-list">
          <li v-for="item in group.items" :key="group.prefix + item.h3_index" class="ord-item">
            <div class="ord-main">
              <span class="ord-name">{{ group.type === 'bridge' ? 'Puente' : item.building_name }}</span>
              <button type="button" class="ord-place" @click="emit('focusHex', item.h3_index)" :title="`Ver ${formatCoords(item.h3_index)} en el mapa`">
                <span v-html="iconSvg('locate', 14)"></span>{{ formatCoords(item.h3_index) }}
              </button>
            </div>
            <div class="ord-side">
              <span class="ord-eta">{{ item.turns_remaining === 1 ? 'Falta' : 'Faltan' }} <strong>{{ item.turns_remaining }}</strong> {{ item.turns_remaining === 1 ? 'día' : 'días' }}</span>
              <button type="button" class="ord-cancel"
                :disabled="cancelling === group.prefix + item.h3_index"
                @click="requestCancel(group.type, item)">
                {{ cancelling === group.prefix + item.h3_index ? 'Cancelando…' : 'Cancelar' }}
              </button>
            </div>
          </li>
        </ul>
      </section>
    </template>

    <!-- Cancel confirmation -->
    <Teleport to="body">
      <div v-if="confirmTarget" class="ord-backdrop" @click.self="confirmTarget = null" @keydown.esc="confirmTarget = null">
        <div class="ord-dialog" role="alertdialog" aria-modal="true" aria-labelledby="ord-dialog-title">
          <h2 id="ord-dialog-title" class="ord-dialog-title">{{ confirmTitle }}</h2>
          <p class="ord-dialog-body">
            <template v-if="confirmTarget.type === 'construction'">
              La obra de <strong>{{ confirmTarget.item.building_name }}</strong> se detendrá y <strong class="ord-loss">no recuperarás el oro invertido</strong>.
            </template>
            <template v-else-if="confirmTarget.type === 'demolition'">
              <strong>{{ confirmTarget.item.building_name }}</strong> seguirá en pie.
            </template>
            <template v-else>
              El puente de <strong>{{ formatCoords(confirmTarget.item.h3_index) }}</strong> seguirá en pie.
            </template>
          </p>
          <div class="ord-dialog-actions">
            <button type="button" class="ord-btn" ref="keepBtn" @click="confirmTarget = null">Seguir con la obra</button>
            <button type="button" class="ord-btn ord-btn-danger" :disabled="cancelling !== null" @click="confirmCancel">
              {{ cancelling ? 'Cancelando…' : confirmVerb }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch, nextTick } from 'vue';
import { iconSvg } from '../utils/icons.js';
import { cellToLatLng } from 'h3-js';
import { getPendingOrders, cancelBuildingConstruction, cancelBuildingDemolition, cancelBridgeDestruction } from '@/services/mapApi.js';

const emit = defineEmits(['focusHex', 'cancelled', 'toast']);

const loading       = ref(true);
const cancelling    = ref(null);
const confirmTarget = ref(null); // { type, item }
const orders        = ref({ constructions: [], demolitions: [], bridge_destructions: [] });

const totalCount = computed(() =>
  orders.value.constructions.length +
  orders.value.demolitions.length +
  orders.value.bridge_destructions.length
);

function formatCoords(h3_index) {
  try {
    const [lat, lng] = cellToLatLng(h3_index);
    return `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(2)}° ${lng >= 0 ? 'E' : 'O'}`;
  } catch { return h3_index; }
}

const groups = computed(() => [
  { type: 'construction', prefix: 'c_', title: 'Construcciones',          items: orders.value.constructions },
  { type: 'demolition',   prefix: 'd_', title: 'Demoliciones',            items: orders.value.demolitions },
  { type: 'bridge',       prefix: 'b_', title: 'Destrucción de puentes',  items: orders.value.bridge_destructions },
].filter(g => g.items.length > 0));

const confirmTitle = computed(() => {
  const t = confirmTarget.value?.type;
  if (t === 'construction') return '¿Cancelar la construcción?';
  if (t === 'demolition')   return '¿Cancelar la demolición?';
  return '¿Cancelar la destrucción del puente?';
});
const confirmVerb = computed(() => {
  const t = confirmTarget.value?.type;
  if (t === 'construction') return 'Cancelar la construcción';
  if (t === 'demolition')   return 'Cancelar la demolición';
  return 'Cancelar la destrucción';
});

// Focus the safe option when the dialog opens
const keepBtn = ref(null);
watch(confirmTarget, async (v) => { if (v) { await nextTick(); keepBtn.value?.focus(); } });

async function load() {
  loading.value = true;
  try {
    const data = await getPendingOrders();
    orders.value = {
      constructions:       data.constructions       ?? [],
      demolitions:         data.demolitions         ?? [],
      bridge_destructions: data.bridge_destructions ?? [],
    };
  } finally {
    loading.value = false;
  }
}

function requestCancel(type, item) {
  confirmTarget.value = { type, item };
}

async function confirmCancel() {
  const { type, item } = confirmTarget.value;
  const h3_index = item.h3_index;
  const key = type === 'construction' ? 'c_' : type === 'demolition' ? 'd_' : 'b_';
  cancelling.value = key + h3_index;
  try {
    if (type === 'construction') await cancelBuildingConstruction(h3_index);
    else if (type === 'demolition') await cancelBuildingDemolition(h3_index);
    else await cancelBridgeDestruction(h3_index);

    confirmTarget.value = null;
    emit('cancelled', { type, h3_index });
    await load();
  } catch (err) {
    emit('toast', err?.response?.data?.message || 'Error al cancelar la orden', 'error');
  } finally {
    cancelling.value = null;
  }
}

onMounted(load);
defineExpose({ load });
</script>

<style scoped>
.ord { display: flex; flex-direction: column; gap: 24px; font-family: var(--font-text); color: var(--bone); }
.ord-empty { margin: 0; padding: 16px 18px; border: 1px dashed var(--umbra-line); border-radius: 4px; color: var(--stone); line-height: 1.5; }

/* Order kind colours: building = verdigris, demolition = bronze, bridge = minium */
.ord-construction { --kind: var(--verdigris); }
.ord-demolition   { --kind: var(--bronze); }
.ord-bridge       { --kind: var(--minium); }

.ord-group { display: flex; flex-direction: column; gap: 10px; }
.ord-group-title { display: flex; align-items: center; gap: 8px; margin: 0; font-family: var(--font-text); font-size: 1rem; font-weight: 700; color: var(--bone); }
.ord-count { min-width: 22px; padding: 0 6px; border-radius: 10px; background: var(--umbra-light); color: var(--stone); font-size: 0.8rem; font-weight: 700; line-height: 20px; text-align: center; }

.ord-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.ord-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px 10px 14px;
  background: var(--umbra);
  border: 1px solid var(--umbra-line);
  border-left: 3px solid var(--kind);
  border-radius: 4px;
}
.ord-main { flex: 1; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ord-name { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ord-place {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  align-self: flex-start;
  padding: 0;
  background: none;
  border: 0;
  font-family: var(--font-text);
  font-size: 0.86rem;
  color: var(--bronze-light);
  cursor: pointer;
}
.ord-place > span { display: inline-flex; color: inherit; }
.ord-place:hover { text-decoration: underline; }
.ord-side { display: flex; align-items: center; gap: 12px; flex-shrink: 0; }
.ord-eta { font-size: 0.9rem; color: var(--stone); white-space: nowrap; }
.ord-eta strong { color: var(--bone); font-variant-numeric: tabular-nums; }
.ord-cancel {
  padding: 5px 10px;
  background: transparent;
  border: 1px solid var(--umbra-line);
  border-radius: 3px;
  font-family: var(--font-text);
  font-size: 0.88rem;
  color: var(--minium-text);
  cursor: pointer;
}
.ord-cancel:hover:not(:disabled) { border-color: var(--minium); background: rgba(179, 57, 43, 0.12); }
.ord-cancel:disabled { opacity: 0.5; cursor: progress; }

/* Dialog */
.ord-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(20, 15, 11, 0.7);
}
.ord-dialog {
  width: 100%;
  max-width: 380px;
  padding: 20px 22px;
  background: var(--umbra);
  border: 1px solid var(--umbra-line);
  border-top: 3px solid var(--minium);
  border-radius: 4px;
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.6);
  font-family: var(--font-text);
  color: var(--bone);
}
.ord-dialog-title { margin: 0 0 8px; font-family: var(--font-text); font-size: 1.1rem; font-weight: 700; color: var(--bone); }
.ord-dialog-body { margin: 0 0 18px; line-height: 1.5; color: var(--bone); }
.ord-dialog-body strong { font-weight: 700; }
.ord-loss { color: var(--minium-text); }
.ord-dialog-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.ord-btn {
  padding: 8px 14px;
  background: transparent;
  border: 1px solid var(--bronze);
  border-radius: 3px;
  font-family: var(--font-text);
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--bronze-light);
  cursor: pointer;
}
.ord-btn:hover:not(:disabled) { background: var(--umbra-light); }
.ord-btn-danger { background: var(--minium); border-color: var(--minium); color: var(--bone); }
.ord-btn-danger:hover:not(:disabled) { filter: brightness(1.12); }
.ord-btn:disabled { opacity: 0.5; cursor: progress; }
</style>
