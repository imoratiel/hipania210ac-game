<template>
  <Teleport to="body">
    <div v-if="show" class="asp-overlay" @click.self="$emit('close')">
      <div class="asp" role="dialog" aria-modal="true" aria-labelledby="asp-title">
        <header class="asp-head">
          <div>
            <h2 id="asp-title" class="asp-title">Abastecer el ejército</h2>
            <p class="asp-sub">En {{ fiefName || 'este territorio' }}. Lo que entregues viaja con el ejército y lo consume en campaña.</p>
          </div>
          <button type="button" ref="closeBtn" class="asp-close" @click="$emit('close')" aria-label="Cerrar" v-html="iconSvg('close', 18)"></button>
        </header>

        <div class="asp-body">
          <section class="asp-res" aria-labelledby="asp-food-title">
            <h3 id="asp-food-title" class="asp-res-title">Comida</h3>
            <dl class="asp-stocks">
              <div><dt>Graneros de la comarca</dt><dd>{{ formatN(comarcaFood) }}</dd></div>
              <div><dt>Con el ejército</dt><dd>{{ formatN(armyFood) }}</dd></div>
            </dl>
            <div class="asp-row">
              <label class="sr-only" for="asp-food">Cantidad de comida</label>
              <input id="asp-food" v-model.number="foodAmount" type="number" min="1" class="asp-input" placeholder="Cantidad" @keyup.enter="doSupply('food', 1)" />
              <button type="button" class="asp-btn asp-btn--primary" :disabled="loading || !(foodAmount > 0)" @click="doSupply('food', 1)">Dar al ejército</button>
              <button type="button" class="asp-btn" :disabled="loading || !(foodAmount > 0)" @click="doSupply('food', -1)">Retirar</button>
            </div>
          </section>

          <section class="asp-res" aria-labelledby="asp-gold-title">
            <h3 id="asp-gold-title" class="asp-res-title">Oro</h3>
            <dl class="asp-stocks">
              <div><dt>Tesoro del reino</dt><dd class="asp-gold">{{ formatN(playerGold) }}</dd></div>
              <div><dt>Con el ejército</dt><dd class="asp-gold">{{ formatN(armyGold) }}</dd></div>
            </dl>
            <div class="asp-row">
              <label class="sr-only" for="asp-gold">Cantidad de oro</label>
              <input id="asp-gold" v-model.number="goldAmount" type="number" min="1" class="asp-input" placeholder="Cantidad" @keyup.enter="doSupply('gold', 1)" />
              <button type="button" class="asp-btn asp-btn--primary" :disabled="loading || !(goldAmount > 0)" @click="doSupply('gold', 1)">Dar al ejército</button>
              <button type="button" class="asp-btn" :disabled="loading || !(goldAmount > 0)" @click="doSupply('gold', -1)">Retirar</button>
            </div>
          </section>

          <p v-if="errorMsg" class="asp-msg asp-msg--err" role="alert">{{ errorMsg }}</p>
          <p v-if="successMsg" class="asp-msg asp-msg--ok" role="status">{{ successMsg }}</p>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, watch, onMounted, onUnmounted, nextTick } from 'vue';
import { supplyArmy, getArmyDetail, getEconomySummary } from '../services/mapApi.js';
import { iconSvg } from '../utils/icons.js';

const props = defineProps({
  show:     { type: Boolean, default: false },
  armyId:   { type: Number,  default: null  },
  h3Index:  { type: String,  default: ''    },
  fiefName: { type: String,  default: ''    },
});
const emit = defineEmits(['close', 'done']);

const foodAmount   = ref(null);
const goldAmount   = ref(null);
const comarcaFood  = ref(0);
const armyFood     = ref(0);
const playerGold = ref(0);
const armyGold   = ref(0);
const loading    = ref(false);
const errorMsg   = ref('');
const successMsg = ref('');
const closeBtn   = ref(null);

const formatN = (v) => Math.round(Number(v) || 0).toLocaleString('es-ES', { useGrouping: 'always' });

async function loadData() {
  if (!props.armyId) return;
  try {
    const [armyRes, econRes] = await Promise.all([
      getArmyDetail(props.armyId),
      getEconomySummary(),
    ]);
    const army = armyRes?.army ?? armyRes;
    armyFood.value    = parseInt(army?.food_provisions) || 0;
    armyGold.value    = parseInt(army?.gold_provisions) || 0;
    comarcaFood.value = parseInt(army?.comarca_food)    || 0;
    playerGold.value  = parseInt(econRes?.player_gold)  || 0;
  } catch {
    errorMsg.value = 'No se pudieron cargar las reservas.';
  }
}

const onKeydown = (e) => { if (e.key === 'Escape' && props.show) emit('close'); };
onMounted(() => window.addEventListener('keydown', onKeydown));
onUnmounted(() => window.removeEventListener('keydown', onKeydown));

watch(() => props.show, (v) => {
  if (v) {
    foodAmount.value = null;
    goldAmount.value = null;
    errorMsg.value   = '';
    successMsg.value = '';
    loadData();
    nextTick(() => closeBtn.value?.focus());
  }
});

async function doSupply(resource, sign) {
  errorMsg.value   = '';
  successMsg.value = '';
  const amount = resource === 'food' ? foodAmount.value : goldAmount.value;
  if (!amount || amount <= 0) return;

  const food_delta = resource === 'food' ? sign * amount : 0;
  const gold_delta = resource === 'gold' ? sign * amount : 0;

  loading.value = true;
  try {
    await supplyArmy(props.armyId, food_delta, gold_delta);
    const label = resource === 'food' ? 'comida' : 'oro';
    successMsg.value = sign > 0
      ? `${formatN(amount)} de ${label} entregados al ejército.`
      : `${formatN(amount)} de ${label} devueltos desde el ejército.`;

    if (resource === 'food') {
      comarcaFood.value -= food_delta;
      armyFood.value    += food_delta;
      foodAmount.value   = null;
    } else {
      playerGold.value -= gold_delta;
      armyGold.value   += gold_delta;
      goldAmount.value  = null;
    }
    emit('done');
  } catch (err) {
    errorMsg.value = err?.response?.data?.message || 'No se pudo abastecer al ejército.';
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.asp-overlay {
  position: fixed; inset: 0; z-index: 9600;
  display: flex; align-items: center; justify-content: center;
  padding: 24px; background: rgba(20, 15, 11, 0.72);
}
.asp {
  display: flex; flex-direction: column; width: 100%; max-width: 520px;
  background: var(--umbra); border: 1px solid var(--umbra-line); border-top: 3px solid var(--verdigris); border-radius: 4px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6);
  font-family: var(--font-text); color: var(--bone); font-variant-numeric: lining-nums;
}
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.asp-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding: 18px 22px 14px; border-bottom: 1px solid var(--umbra-line); }
.asp-title { margin: 0; font-family: var(--font-display); font-size: 1.3rem; font-weight: 600; color: var(--bone); }
.asp-sub { margin: 4px 0 0; color: var(--stone); line-height: 1.45; }
.asp-close {
  display: grid; place-items: center; width: 34px; height: 34px; flex-shrink: 0; padding: 0;
  background: none; border: 1px solid var(--umbra-line); border-radius: 3px; color: var(--stone); cursor: pointer;
}
.asp-close:hover { color: var(--bone); border-color: var(--bronze); }
.asp-body { padding: 16px 22px 22px; display: flex; flex-direction: column; gap: 18px; }

.asp-res { display: flex; flex-direction: column; gap: 10px; }
.asp-res + .asp-res { padding-top: 18px; border-top: 1px solid var(--umbra-line); }
.asp-res-title { margin: 0; font-family: var(--font-text); font-size: 1.05rem; font-weight: 700; color: var(--bone); }
.asp-stocks { display: grid; grid-template-columns: 1fr 1fr; margin: 0; background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 4px; }
.asp-stocks > div { padding: 10px 14px; }
.asp-stocks > div + div { border-left: 1px solid var(--umbra-line); }
.asp-stocks dt { font-size: 0.88rem; color: var(--stone); }
.asp-stocks dd { margin: 0; font-size: 1.25rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.asp-gold { color: var(--gold); }

.asp-row { display: flex; gap: 8px; flex-wrap: wrap; }
.asp-input {
  flex: 1; min-width: 110px; padding: 8px 12px; background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 3px;
  font-family: var(--font-text); font-size: 1rem; font-weight: 700; color: var(--bone); font-variant-numeric: lining-nums tabular-nums;
}
.asp-input:focus { outline: 2px solid var(--bronze); outline-offset: 1px; border-color: var(--bronze); }
.asp-btn {
  display: inline-flex; align-items: center; justify-content: center; padding: 8px 14px;
  background: none; border: 1px solid var(--bronze); border-radius: 3px; cursor: pointer; white-space: nowrap;
  font-family: var(--font-text); font-size: 0.95rem; font-weight: 700; color: var(--bronze-light);
}
.asp-btn:hover:not(:disabled) { background: var(--umbra-light); }
.asp-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.asp-btn--primary { background: var(--bronze); color: var(--umbra-deep); }
.asp-btn--primary:hover:not(:disabled) { background: var(--bronze-light); }
.asp-close:focus-visible, .asp-btn:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 2px; }

.asp-msg { margin: 0; }
.asp-msg--err { color: var(--minium-text); }
.asp-msg--ok { color: var(--verdigris-text); }

@media (max-width: 560px) {
  .asp-overlay { padding: 0; align-items: flex-end; }
  .asp { border-radius: 4px 4px 0 0; }
  .asp-input { flex-basis: 100%; }
  .asp-btn { flex: 1; }
}
</style>
