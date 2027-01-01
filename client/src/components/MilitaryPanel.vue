<template>
  <div class="mil">
    <div v-if="!fief" class="mil-state">
      <p>Elige en la lista del reino el territorio donde quieres reclutar.</p>
      <button type="button" class="mil-btn mil-btn--quiet" @click="$emit('back')">Ver los territorios</button>
    </div>

    <template v-else>
      <header class="mil-head">
        <button type="button" class="mil-back" @click="$emit('back')">
          <span class="mil-back-icon" v-html="iconSvg('chevron', 14)"></span> Territorios
        </button>
        <h3 class="mil-title">Reclutar en {{ fief.name }}</h3>
      </header>

      <dl class="mil-ledger">
        <div>
          <dt>Reclutas disponibles</dt>
          <dd class="mil-ledger-value" :class="{ 'is-zero': recruitablePool === 0 }">
            {{ recruitablePool === null ? '…' : formatNumber(recruitablePool) }}
          </dd>
        </div>
        <div>
          <dt>Tesoro</dt>
          <dd class="mil-ledger-value mil-gold">{{ formatNumber(playerGold) }}</dd>
        </div>
        <div>
          <dt>Ejércitos</dt>
          <dd class="mil-ledger-value" :class="{ 'is-full': armyCount >= armyLimit }">{{ armyCount }} de {{ armyLimit }}</dd>
        </div>
      </dl>

      <div class="mil-mode" role="radiogroup" aria-label="Destino de las tropas">
        <button type="button" role="radio" class="mil-mode-btn" :aria-checked="recruitMode === 'field'" @click="recruitMode = 'field'">
          <span class="mil-mode-icon" v-html="iconSvg('troops', 18)"></span>
          <span class="mil-mode-text">
            <span class="mil-mode-name">Nuevo ejército</span>
            <span class="mil-mode-desc">Puede moverse y atacar</span>
          </span>
        </button>
        <button type="button" role="radio" class="mil-mode-btn" :aria-checked="recruitMode === 'garrison'" @click="recruitMode = 'garrison'">
          <span class="mil-mode-icon" v-html="iconSvg('garrison', 18)"></span>
          <span class="mil-mode-text">
            <span class="mil-mode-name">Guarnición</span>
            <span class="mil-mode-desc">Se queda a defender este territorio</span>
          </span>
        </button>
        <button v-if="fieldArmies.length" type="button" role="radio" class="mil-mode-btn" :aria-checked="recruitMode === 'reinforce'" @click="recruitMode = 'reinforce'">
          <span class="mil-mode-icon" v-html="iconSvg('merge', 18)"></span>
          <span class="mil-mode-text">
            <span class="mil-mode-name">Reforzar ejército</span>
            <span class="mil-mode-desc">Se suman a un ejército que está aquí</span>
          </span>
        </button>
      </div>

      <div v-if="recruitMode === 'reinforce'" class="mil-section">
        <label for="mil-target" class="mil-section-title">Ejército</label>
        <select id="mil-target" v-model="targetArmyId" class="mil-text">
          <option v-for="a in fieldArmies" :key="a.army_id" :value="a.army_id">
            {{ a.name }} ({{ formatNumber(a.total_troops) }} soldados)
          </option>
        </select>
      </div>

      <p v-if="atFieldArmyLimit" class="mil-note mil-note--bad">
        Ya mandas {{ armyCount }} de {{ armyLimit }} ejércitos. Para formar otro necesitas más territorios; mientras tanto puedes reclutar como guarnición<template v-if="fieldArmies.length"> o reforzar un ejército que esté aquí</template>.
      </p>
      <p v-else-if="recruitMode === 'garrison'" class="mil-note">
        Las tropas no podrán moverse, pero defenderán el territorio con el bono de su edificio militar. Si ya hay guarnición, se suman a ella.
      </p>

      <section class="mil-section" aria-labelledby="mil-units">
        <h4 id="mil-units" class="mil-section-title">Unidades</h4>
        <p v-if="loading" class="mil-state">Cargando las unidades…</p>
        <ul v-else class="mil-units">
          <li v-for="unit in availableUnitTypes" :key="unit.unit_type_id" class="mil-unit"
            :class="{ 'is-picked': unitQuantities[unit.unit_type_id] > 0, 'is-off': !canAffordAtLeastOne(unit) || atFieldArmyLimit }">
            <div class="mil-unit-info">
              <span class="mil-unit-name">{{ unit.name }}</span>
              <p v-if="unit.descrip" class="mil-unit-desc">{{ unit.descrip }}</p>
              <p class="mil-unit-stats">Ataque {{ unit.attack }} · vida {{ unit.health_points }} · velocidad {{ unit.speed }}</p>
              <p class="mil-unit-cost">
                <span :class="unit.requirements.some(isInsufficient) ? 'mil-short' : 'mil-gold'">{{ costText(unit.requirements) }}</span>
                por soldado · mantenimiento {{ formatNumber(unit.gold_upkeep) }} de oro al día
              </p>
            </div>
            <div class="mil-qty">
              <button type="button" class="mil-step" @click="decrementUnit(unit)" :disabled="!unitQuantities[unit.unit_type_id] || atFieldArmyLimit" :aria-label="`Uno menos de ${unit.name}`">−</button>
              <input type="number" min="0" :max="recruitablePool ?? 9999999" :value="unitQuantities[unit.unit_type_id] || 0"
                @change="setUnitQuantity(unit, $event.target.value)" class="mil-input" :disabled="atFieldArmyLimit" :aria-label="`Cantidad de ${unit.name}`" />
              <button type="button" class="mil-step" @click="incrementUnit(unit)" :disabled="!canAffordAtLeastOne(unit) || atFieldArmyLimit || poolLeft <= 0" :aria-label="`Uno más de ${unit.name}`">+</button>
            </div>
          </li>
        </ul>
      </section>

      <div v-if="recruitMode === 'field' && !atFieldArmyLimit" class="mil-section">
        <label for="mil-name" class="mil-section-title">Nombre del ejército</label>
        <input id="mil-name" v-model="armyName" type="text" maxlength="100" class="mil-text" placeholder="Si lo dejas vacío se le pondrá uno" />
      </div>

      <footer v-if="totalSelectedTroops > 0 && !atFieldArmyLimit" class="mil-foot">
        <div class="mil-foot-sum">
          <span class="mil-foot-main">{{ formatNumber(totalSelectedTroops) }} soldados por
            <span :class="playerGold < totalCost.gold ? 'mil-short' : 'mil-gold'">{{ formatNumber(totalCost.gold) }} de oro</span>
          </span>
          <span class="mil-foot-note">
            <template v-if="overPool">Solo hay {{ formatNumber(recruitablePool) }} reclutas disponibles.</template>
            <template v-else-if="playerGold < totalCost.gold">Te faltan {{ formatNumber(totalCost.gold - playerGold) }} de oro.</template>
            <template v-else>Mantenimiento: {{ formatNumber(totalUpkeep.gold) }} de oro al día</template>
          </span>
        </div>
        <button type="button" class="mil-btn mil-btn--primary" :disabled="!canBulkRecruit || isRecruiting" @click="handleBulkRecruit">
          <template v-if="isRecruiting">Reclutando…</template>
          <template v-else-if="recruitMode === 'garrison'">Acuartelar {{ formatNumber(totalSelectedTroops) }}</template>
          <template v-else-if="recruitMode === 'reinforce'">Reforzar con {{ formatNumber(totalSelectedTroops) }}</template>
          <template v-else>Reclutar {{ formatNumber(totalSelectedTroops) }}</template>
        </button>
      </footer>
    </template>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch } from 'vue';
import { iconSvg } from '../utils/icons.js';

const props = defineProps({
  fief: Object,
  unitTypes: Array,
  loading: Boolean,
  playerGold: Number,
  isRecruiting: Boolean,
  armyCount: { type: Number, default: 0 },
  armyLimit: { type: Number, default: 2 },
  recruitablePool: { type: Number, default: null },
  playerCultureId: { type: Number, default: null },
  // Own field armies standing on this fief: [{ army_id, name, total_troops }]
  fieldArmies: { type: Array, default: () => [] },
});

const emit = defineEmits(['bulkRecruit', 'back']);

const armyName = ref('');
const recruitMode = ref('field');  // 'field' | 'garrison' | 'reinforce'
const targetArmyId = ref(null);

// Default target: the biggest army here. Drop the mode if no army is left.
watch(() => props.fieldArmies, (list) => {
  if (!list.length) {
    targetArmyId.value = null;
    if (recruitMode.value === 'reinforce') recruitMode.value = 'field';
    return;
  }
  if (!list.some(a => a.army_id === targetArmyId.value)) {
    targetArmyId.value = [...list].sort((a, b) => b.total_troops - a.total_troops)[0].army_id;
  }
}, { immediate: true });
const unitQuantities = reactive({});

// Solo muestra unidades de la cultura del jugador
const availableUnitTypes = computed(() => {
  if (!props.unitTypes) return [];
  if (!props.playerCultureId) return props.unitTypes;
  return props.unitTypes.filter(u => u.culture_id === props.playerCultureId);
});

const formatNumber = (val) => {
  if (val === null || val === undefined || isNaN(val)) return '0';
  return Math.round(val).toLocaleString('es-ES', { useGrouping: 'always' });
};

const RESOURCE_LABEL = { gold: 'oro', wood_stored: 'madera', stone_stored: 'piedra', iron_stored: 'hierro' };
const costText = (reqs) => (reqs && reqs.length)
  ? reqs.map(r => `${formatNumber(r.amount)} de ${RESOURCE_LABEL[r.resource_type] || r.resource_type}`).join(', ')
  : 'sin coste';

const isInsufficient = (req) => {
  if (!props.fief) return false;
  const { resource_type: type, amount } = req;
  if (type === 'gold') return props.playerGold < amount;
  if (type === 'wood_stored') return (props.fief.wood || 0) < amount;
  if (type === 'stone_stored') return (props.fief.stone || 0) < amount;
  if (type === 'iron_stored') return (props.fief.iron || 0) < amount;
  return false;
};

const canAffordAtLeastOne = (unit) => unit.requirements.every(req => !isInsufficient(req));

const poolLeft = computed(() =>
  props.recruitablePool === null ? Infinity : props.recruitablePool - totalSelectedTroops.value
);
const overPool = computed(() => poolLeft.value < 0);

const incrementUnit = (unit) => {
  if (poolLeft.value <= 0) return;
  unitQuantities[unit.unit_type_id] = (unitQuantities[unit.unit_type_id] || 0) + 1;
};

const decrementUnit = (unit) => {
  const current = unitQuantities[unit.unit_type_id] || 0;
  if (current > 0) unitQuantities[unit.unit_type_id] = current - 1;
};

const setUnitQuantity = (unit, value) => {
  const qty = Math.max(0, parseInt(value) || 0);
  unitQuantities[unit.unit_type_id] = qty;
};

const totalSelectedTroops = computed(() =>
  Object.values(unitQuantities).reduce((s, q) => s + (q || 0), 0)
);

const totalCost = computed(() => {
  const cost = { gold: 0, wood_stored: 0, stone_stored: 0, iron_stored: 0 };
  for (const unit of availableUnitTypes.value) {
    const qty = unitQuantities[unit.unit_type_id] || 0;
    if (qty === 0) continue;
    for (const req of unit.requirements) {
      cost[req.resource_type] = (cost[req.resource_type] || 0) + req.amount * qty;
    }
  }
  return cost;
});

const totalUpkeep = computed(() => {
  const result = { gold: 0 };
  for (const unit of availableUnitTypes.value) {
    const qty = unitQuantities[unit.unit_type_id] || 0;
    result.gold += (unit.gold_upkeep || 0) * qty;
  }
  return result;
});

const atFieldArmyLimit = computed(() =>
  recruitMode.value === 'field' && props.armyCount >= props.armyLimit
);

const canBulkRecruit = computed(() => {
  if (!props.fief || totalSelectedTroops.value === 0) return false;
  if (recruitMode.value === 'reinforce' && !targetArmyId.value) return false;
  const c = totalCost.value;
  if (overPool.value) return false;
  if (props.playerGold < c.gold) return false;
  if ((props.fief.wood || 0) < c.wood_stored) return false;
  if ((props.fief.stone || 0) < c.stone_stored) return false;
  if ((props.fief.iron || 0) < c.iron_stored) return false;
  return true;
});

const handleBulkRecruit = () => {
  const units = Object.entries(unitQuantities)
    .filter(([, qty]) => qty > 0)
    .map(([unit_type_id, quantity]) => ({ unit_type_id: parseInt(unit_type_id), quantity }));

  emit('bulkRecruit', {
    fief: props.fief,
    army_name: armyName.value.trim(),
    units,
    mode: recruitMode.value,
    army_id: recruitMode.value === 'reinforce' ? targetArmyId.value : null,
  });

  Object.keys(unitQuantities).forEach(k => { unitQuantities[k] = 0; });
  armyName.value = '';
};
</script>

<style scoped>
.mil { display: flex; flex-direction: column; gap: 18px; color: var(--bone); font-family: var(--font-text); font-variant-numeric: lining-nums; }
.mil-state { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 16px 18px; border: 1px dashed var(--umbra-line); border-radius: 4px; color: var(--stone); }
.mil-state p { margin: 0; }

.mil-head { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
.mil-back { display: inline-flex; align-items: center; gap: 4px; padding: 0; background: none; border: 0; cursor: pointer; font-family: var(--font-text); font-size: 0.92rem; color: var(--bronze-light); }
.mil-back:hover { text-decoration: underline; }
.mil-back-icon { display: inline-flex; transform: rotate(180deg); color: inherit; }
.mil-title { margin: 0; font-family: var(--font-display); font-size: 1.4rem; font-weight: 600; color: var(--bone); }

.mil-ledger { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 0; background: var(--umbra); border: 1px solid var(--umbra-line); border-radius: 4px; }
.mil-ledger > div { padding: 12px 16px; }
.mil-ledger > div + div { border-left: 1px solid var(--umbra-line); }
.mil-ledger dt { font-size: 0.88rem; color: var(--stone); }
.mil-ledger dd { margin: 0; }
.mil-ledger-value { font-size: 1.35rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.mil-ledger-value.is-zero, .mil-ledger-value.is-full { color: var(--minium-text); }
.mil-gold { color: var(--gold); font-weight: 700; }
.mil-short { color: var(--minium-text); font-weight: 700; }

.mil-mode { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
.mil-mode-btn {
  display: flex; align-items: center; gap: 12px; padding: 12px 14px; text-align: left; cursor: pointer;
  background: var(--umbra); border: 1px solid var(--umbra-line); border-radius: 4px; font-family: var(--font-text);
}
.mil-mode-btn:hover { border-color: var(--bronze); }
.mil-mode-btn[aria-checked="true"] { border-color: var(--bronze-light); background: var(--umbra-light); box-shadow: inset 0 0 0 1px var(--bronze-light); }
.mil-mode-icon { display: inline-flex; color: var(--stone); }
.mil-mode-btn[aria-checked="true"] .mil-mode-icon { color: var(--bronze-light); }
.mil-mode-text { display: flex; flex-direction: column; }
.mil-mode-name { font-weight: 700; color: var(--bone); }
.mil-mode-desc { font-size: 0.86rem; color: var(--stone); }

.mil-note { margin: 0; padding: 10px 14px; background: var(--umbra); border-left: 3px solid var(--umbra-line); color: var(--stone); line-height: 1.5; }
.mil-note--bad { border-left-color: var(--minium); color: var(--bone); }

.mil-section { display: flex; flex-direction: column; gap: 8px; }
.mil-section-title { margin: 0; font-size: 1.02rem; font-weight: 700; color: var(--bone); }
.mil-units { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.mil-unit {
  display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 14px;
  background: var(--umbra); border: 1px solid var(--umbra-line); border-left: 3px solid var(--umbra-line); border-radius: 3px;
}
.mil-unit.is-picked { border-left-color: var(--bronze); }
.mil-unit.is-off { opacity: 0.6; }
.mil-unit-info { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.mil-unit-name { font-family: var(--font-display); font-weight: 600; font-size: 1.05rem; color: var(--bone); }
.mil-unit-desc { margin: 0; font-size: 0.9rem; color: var(--stone); line-height: 1.45; }
.mil-unit-stats, .mil-unit-cost { margin: 0; font-size: 0.88rem; color: var(--stone); }

.mil-qty { display: flex; align-items: center; flex-shrink: 0; }
.mil-step {
  width: 32px; height: 34px; padding: 0; background: var(--umbra-deep); border: 1px solid var(--umbra-line); color: var(--bronze-light);
  font-size: 1.1rem; font-weight: 700; cursor: pointer;
}
.mil-step:first-child { border-radius: 3px 0 0 3px; }
.mil-step:last-child { border-radius: 0 3px 3px 0; }
.mil-step:hover:not(:disabled) { background: var(--umbra-light); }
.mil-step:disabled { color: var(--stone); opacity: 0.5; cursor: not-allowed; }
.mil-input {
  width: 64px; height: 34px; padding: 0 4px; text-align: center; -moz-appearance: textfield;
  background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-left: 0; border-right: 0;
  font-family: var(--font-text); font-size: 1rem; font-weight: 700; color: var(--bone); font-variant-numeric: lining-nums tabular-nums;
}
.mil-input::-webkit-outer-spin-button, .mil-input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
.mil-input:focus, .mil-text:focus { outline: 2px solid var(--bronze); outline-offset: 0; }
.mil-text {
  padding: 8px 12px; background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 3px;
  font-family: var(--font-text); font-size: 1rem; color: var(--bone);
}

.mil-foot {
  position: sticky; bottom: 0; z-index: 2;
  display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
  padding: 12px 16px; background: var(--umbra-light); border: 1px solid var(--bronze); border-radius: 4px;
  box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.35);
}
.mil-foot-sum { display: flex; flex-direction: column; }
.mil-foot-main { font-weight: 700; color: var(--bone); }
.mil-foot-note { font-size: 0.88rem; color: var(--stone); }

.mil-btn {
  display: inline-flex; align-items: center; justify-content: center; padding: 8px 18px;
  background: none; border: 1px solid var(--bronze); border-radius: 3px; cursor: pointer; white-space: nowrap;
  font-family: var(--font-text); font-size: 0.98rem; font-weight: 700; color: var(--bronze-light);
}
.mil-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.mil-btn--primary { background: var(--bronze); color: var(--umbra-deep); }
.mil-btn--primary:hover:not(:disabled) { background: var(--bronze-light); }
.mil-btn--quiet { border-color: var(--umbra-line); color: var(--stone); font-weight: 500; }
.mil-btn--quiet:hover:not(:disabled) { color: var(--bone); border-color: var(--bronze); }
.mil-back:focus-visible, .mil-btn:focus-visible, .mil-step:focus-visible, .mil-mode-btn:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 2px; }

@media (max-width: 600px) {
  .mil-ledger > div { padding: 10px 12px; }
  .mil-ledger-value { font-size: 1.1rem; }
  .mil-mode { grid-template-columns: 1fr; }
  .mil-unit { flex-direction: column; align-items: stretch; }
  .mil-qty { align-self: flex-end; }
}
</style>
