<template>
  <Teleport to="body">
    <div v-if="show" class="adp-overlay" @click.self="$emit('close')">
      <div class="adp" role="dialog" aria-modal="true" aria-labelledby="adp-title">
        <header class="adp-head">
          <div>
            <h2 id="adp-title" class="adp-title">Licenciar tropas</h2>
            <p class="adp-sub">Los soldados licenciados vuelven como población a los territorios de la comarca.</p>
          </div>
          <button type="button" ref="closeBtn" class="adp-close" @click="$emit('close')" aria-label="Cerrar" v-html="iconSvg('close', 18)"></button>
        </header>

        <div class="adp-body">
          <p v-if="loading" class="adp-state">Cargando las tropas…</p>
          <p v-else-if="!troopList.length && !successMsg" class="adp-state">Este ejército no tiene tropas.</p>

          <template v-else>
            <table v-if="troopList.length" class="adp-table">
              <thead>
                <tr>
                  <th scope="col">Unidad</th>
                  <th scope="col" class="num">En filas</th>
                  <th scope="col" class="num">A licenciar</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="t in troopList" :key="t.unit_type_id">
                  <td class="adp-unit">{{ t.unit_name }}</td>
                  <td class="num">{{ fmtNum(t.quantity) }}</td>
                  <td class="num">
                    <div class="adp-qty">
                      <button type="button" class="adp-all" @click="selectAll(t)">Todos</button>
                      <label class="sr-only" :for="`adp-q-${t.unit_type_id}`">Cuántos {{ t.unit_name }}</label>
                      <input :id="`adp-q-${t.unit_type_id}`" v-model.number="selections[t.unit_type_id]"
                        type="number" min="0" :max="t.quantity" class="adp-input" @input="clamp(t)" />
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>

            <p v-if="errorMsg" class="adp-msg adp-msg--err" role="alert">{{ errorMsg }}</p>
            <p v-if="successMsg" class="adp-msg adp-msg--ok" role="status">{{ successMsg }}</p>

            <div v-if="confirmFull" class="adp-confirm" role="alertdialog" aria-labelledby="adp-confirm-text">
              <p id="adp-confirm-text">
                Se licenciarán los {{ fmtNum(totalTroops) }} soldados y el ejército dejará de existir. No se puede deshacer.
              </p>
              <div class="adp-actions">
                <button type="button" class="adp-btn adp-btn--quiet" @click="confirmFull = false">Mantener el ejército</button>
                <button type="button" class="adp-btn adp-btn--danger-solid" :disabled="busy" @click="doDischarge(true)">Disolver el ejército</button>
              </div>
            </div>

            <div v-else-if="troopList.length" class="adp-actions adp-actions--split">
              <button type="button" class="adp-btn adp-btn--danger" :disabled="busy" @click="confirmFull = true">Disolver el ejército</button>
              <button type="button" class="adp-btn adp-btn--primary" :disabled="busy || totalSelected === 0" @click="doDischarge(false)">
                {{ busy ? 'Licenciando…' : (totalSelected ? `Licenciar ${fmtNum(totalSelected)}` : 'Licenciar') }}
              </button>
            </div>
          </template>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue';
import { getArmyDetail, dischargeArmy } from '../services/mapApi.js';
import { iconSvg } from '../utils/icons.js';

const props = defineProps({
  show:   { type: Boolean, default: false },
  armyId: { type: Number,  default: null  },
});
const emit = defineEmits(['close', 'done']);

const loading    = ref(false);
const busy       = ref(false);
const troopList  = ref([]);
const selections = ref({});
const errorMsg   = ref('');
const successMsg = ref('');
const confirmFull = ref(false);
const closeBtn   = ref(null);

const totalSelected = computed(() =>
  Object.values(selections.value).reduce((s, v) => s + (parseInt(v) || 0), 0)
);

const fmtNum = (n) => Number(n || 0).toLocaleString('es-ES', { useGrouping: 'always' });
const totalTroops = computed(() => troopList.value.reduce((s, t) => s + t.quantity, 0));
const selectAll = (t) => { selections.value[t.unit_type_id] = t.quantity; };

const clamp = (t) => {
  const v = parseInt(selections.value[t.unit_type_id]) || 0;
  selections.value[t.unit_type_id] = Math.max(0, Math.min(v, t.quantity));
};

async function loadData() {
  if (!props.armyId) return;
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await getArmyDetail(props.armyId);
    const byType = {};
    for (const t of (res?.troops ?? [])) {
      if (!byType[t.unit_type_id]) byType[t.unit_type_id] = { unit_type_id: t.unit_type_id, unit_name: t.unit_name, quantity: 0 };
      byType[t.unit_type_id].quantity += parseInt(t.quantity) || 0;
    }
    troopList.value = Object.values(byType);
    selections.value = Object.fromEntries(troopList.value.map(t => [t.unit_type_id, 0]));
  } catch {
    errorMsg.value = 'No se pudieron cargar las tropas.';
  } finally {
    loading.value = false;
  }
}

watch(() => props.show, (v) => {
  if (v) {
    errorMsg.value = '';
    successMsg.value = '';
    confirmFull.value = false;
    loadData();
    nextTick(() => closeBtn.value?.focus());
  }
});

const onKeydown = (e) => { if (e.key === 'Escape' && props.show) emit('close'); };
onMounted(() => window.addEventListener('keydown', onKeydown));
onUnmounted(() => window.removeEventListener('keydown', onKeydown));

async function doDischarge(full) {
  errorMsg.value   = '';
  successMsg.value = '';
  confirmFull.value = false;
  busy.value = true;
  try {
    const troops = full ? [] : troopList.value
      .filter(t => (selections.value[t.unit_type_id] || 0) > 0)
      .map(t => ({ unit_type_id: t.unit_type_id, quantity: selections.value[t.unit_type_id] }));

    const res = await dischargeArmy(props.armyId, troops, full);
    successMsg.value = res.message;

    if (res.army_dissolved) {
      setTimeout(() => emit('done', { dissolved: true, message: res.message }), 1200);
    } else {
      // Update local troop list
      if (full) {
        troopList.value = [];
      } else {
        for (const t of troops) {
          const found = troopList.value.find(x => x.unit_type_id === t.unit_type_id);
          if (found) found.quantity -= t.quantity;
        }
        troopList.value = troopList.value.filter(t => t.quantity > 0);
        selections.value = Object.fromEntries(troopList.value.map(t => [t.unit_type_id, 0]));
      }
      emit('done', { dissolved: false, message: res.message });
    }
  } catch (err) {
    errorMsg.value = err?.response?.data?.message || 'No se pudo licenciar a las tropas.';
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.adp-overlay {
  position: fixed; inset: 0; z-index: 9600;
  display: flex; align-items: center; justify-content: center;
  padding: 24px; background: rgba(20, 15, 11, 0.72);
}
.adp {
  display: flex; flex-direction: column;
  width: 100%; max-width: 520px; max-height: min(88vh, 760px);
  background: var(--umbra); border: 1px solid var(--umbra-line); border-top: 3px solid var(--minium); border-radius: 4px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6);
  font-family: var(--font-text); color: var(--bone); font-variant-numeric: lining-nums;
}
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.adp-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding: 18px 22px 14px; border-bottom: 1px solid var(--umbra-line); }
.adp-title { margin: 0; font-family: var(--font-display); font-size: 1.3rem; font-weight: 600; color: var(--bone); }
.adp-sub { margin: 4px 0 0; color: var(--stone); line-height: 1.45; }
.adp-close {
  display: grid; place-items: center; width: 34px; height: 34px; flex-shrink: 0; padding: 0;
  background: none; border: 1px solid var(--umbra-line); border-radius: 3px; color: var(--stone); cursor: pointer;
}
.adp-close:hover { color: var(--bone); border-color: var(--bronze); }
.adp-body { padding: 16px 22px 22px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; }
.adp-state { margin: 0; padding: 16px 18px; border: 1px dashed var(--umbra-line); border-radius: 4px; color: var(--stone); }

.adp-table { width: 100%; border-collapse: collapse; }
.adp-table th { padding: 8px 10px; text-align: left; font-weight: 500; font-size: 0.9rem; color: var(--stone); border-bottom: 1px solid var(--umbra-line); }
.adp-table td { padding: 8px 10px; border-bottom: 1px solid rgba(90, 72, 56, 0.45); }
.adp-table .num { text-align: right; font-variant-numeric: tabular-nums; }
.adp-unit { font-family: var(--font-display); font-weight: 600; }
.adp-qty { display: inline-flex; align-items: center; gap: 8px; }
.adp-all { padding: 0; background: none; border: 0; color: var(--bronze-light); cursor: pointer; font-family: var(--font-text); font-size: 0.88rem; }
.adp-all:hover { text-decoration: underline; }
.adp-input {
  width: 84px; padding: 6px 10px; background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 3px;
  font-family: var(--font-text); font-size: 1rem; font-weight: 700; color: var(--bone); text-align: right;
  font-variant-numeric: lining-nums tabular-nums;
}
.adp-input:focus { outline: 2px solid var(--bronze); outline-offset: 1px; border-color: var(--bronze); }

.adp-msg { margin: 0; }
.adp-msg--err { color: var(--minium-text); }
.adp-msg--ok { color: var(--verdigris-text); }

.adp-confirm { display: flex; flex-direction: column; gap: 12px; padding: 12px 14px; background: var(--umbra-deep); border-left: 3px solid var(--minium); }
.adp-confirm p { margin: 0; line-height: 1.5; }
.adp-actions { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.adp-actions--split { justify-content: space-between; }

.adp-btn {
  display: inline-flex; align-items: center; justify-content: center; padding: 8px 16px;
  background: none; border: 1px solid var(--bronze); border-radius: 3px; cursor: pointer; white-space: nowrap;
  font-family: var(--font-text); font-size: 0.95rem; font-weight: 700; color: var(--bronze-light);
}
.adp-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.adp-btn--primary { background: var(--bronze); color: var(--umbra-deep); }
.adp-btn--primary:hover:not(:disabled) { background: var(--bronze-light); }
.adp-btn--quiet { border-color: var(--umbra-line); color: var(--stone); font-weight: 500; }
.adp-btn--quiet:hover:not(:disabled) { color: var(--bone); border-color: var(--bronze); }
.adp-btn--danger { border-color: var(--minium); color: var(--minium-text); }
.adp-btn--danger:hover:not(:disabled) { background: rgba(179, 57, 43, 0.14); }
.adp-btn--danger-solid { background: var(--minium); border-color: var(--minium); color: var(--bone); }
.adp-btn--danger-solid:hover:not(:disabled) { filter: brightness(1.12); }
.adp-close:focus-visible, .adp-btn:focus-visible, .adp-all:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 2px; }

@media (max-width: 560px) {
  .adp-overlay { padding: 0; align-items: flex-end; }
  .adp { max-height: 92vh; border-radius: 4px 4px 0 0; }
  .adp-all { display: none; }
}
</style>
