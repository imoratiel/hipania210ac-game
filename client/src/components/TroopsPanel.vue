<template>
  <div class="trp">
    <div v-if="loading" class="trp-state">Pasando revista a tus ejércitos…</div>

    <div v-else-if="armies.length === 0" class="trp-state">
      No tienes ejércitos. Recluta tu primera unidad desde un territorio con edificio militar o desde tu capital.
    </div>

    <template v-else>
      <!-- ── Ledger ─────────────────────────────────────────── -->
      <dl class="trp-ledger">
        <div class="ledger-item">
          <dt>Ejércitos en campaña</dt>
          <dd class="ledger-value">{{ fmt(fieldArmiesCount) }}</dd>
          <dd class="ledger-note">{{ fmt(garrisonCount) }} {{ garrisonCount === 1 ? 'guarnición' : 'guarniciones' }}</dd>
        </div>
        <div class="ledger-item">
          <dt>Tropas</dt>
          <dd class="ledger-value">{{ fmt(totalUnits) }}</dd>
        </div>
        <div class="ledger-item">
          <dt>Fuerza</dt>
          <dd class="ledger-value">{{ fmt(totalCombatPower) }}</dd>
          <dd class="ledger-note">suma del ataque de todas las tropas</dd>
        </div>
        <div class="ledger-item">
          <dt>Moral media</dt>
          <dd class="ledger-value" :class="`lvl-${level(averageMorale, 70, 40)}`">{{ averageMorale }}%</dd>
        </div>
        <div class="ledger-item">
          <dt>Estamina media</dt>
          <dd class="ledger-value" :class="`lvl-${level(averageMinStamina, 60, 25)}`">{{ averageMinStamina }}%</dd>
          <dd class="ledger-note">de la unidad más cansada de cada ejército</dd>
        </div>
      </dl>

      <!-- ── Armies ─────────────────────────────────────────── -->
      <div class="trp-table-wrap">
        <table class="trp-table">
          <thead>
            <tr>
              <th scope="col">Ejército</th>
              <th scope="col" class="num">Tropas</th>
              <th scope="col" class="num">Fuerza</th>
              <th scope="col">Moral y estamina</th>
              <th scope="col">Situación</th>
              <th scope="col"><span class="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="army in armies" :key="army.army_id" :class="{ 'trp-row-alert': army.enemy_count > 0 }">
              <td>
                <button type="button" class="trp-name" @click="openInspect(army)" :title="`Ver detalles de ${army.name}`">{{ army.name }}</button>
                <span v-if="army.is_garrison" class="trp-kind">Guarnición</span>
              </td>
              <td class="num">{{ fmt(army.total_troops) }}</td>
              <td class="num">{{ fmt(army.total_combat_power) }}</td>
              <td>
                <div class="trp-meters">
                  <div class="trp-meter" :class="`lvl-${level(army.average_moral, 70, 40)}`">
                    <span class="trp-meter-label">Moral</span>
                    <span class="trp-meter-bar"><span :style="{ width: clamp(army.average_moral) + '%' }"></span></span>
                    <span class="trp-meter-value">{{ army.average_moral }}%</span>
                  </div>
                  <div class="trp-meter" :class="`lvl-${level(army.min_stamina, 60, 25)}`">
                    <span class="trp-meter-label">Estamina</span>
                    <span class="trp-meter-bar"><span :style="{ width: clamp(army.min_stamina) + '%' }"></span></span>
                    <span class="trp-meter-value">{{ army.min_stamina || 0 }}%</span>
                  </div>
                </div>
              </td>
              <td>
                <span class="trp-status" :class="`trp-status-${status(army).key}`">{{ status(army).text }}</span>
                <span class="trp-place">{{ placeOf(army) }}</span>
              </td>
              <td>
                <div class="trp-actions">
                  <button v-for="act in actionsFor(army)" :key="act.key" type="button"
                    class="trp-act" :class="`trp-act-${act.key}`"
                    :disabled="act.disabled" :title="act.title" :aria-label="act.title"
                    @click="act.run()">
                    <span v-html="iconSvg(act.icon, 18)"></span>
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- ── Mobile cards ───────────────────────────────────── -->
      <ul class="trp-cards">
        <li v-for="army in armies" :key="'card-' + army.army_id" class="trp-card" :class="{ 'trp-row-alert': army.enemy_count > 0 }">
          <div class="trp-card-head">
            <button type="button" class="trp-name" @click="openInspect(army)">{{ army.name }}</button>
            <span v-if="army.is_garrison" class="trp-kind">Guarnición</span>
          </div>
          <span class="trp-status" :class="`trp-status-${status(army).key}`">{{ status(army).text }}</span>
          <span class="trp-place">{{ placeOf(army) }}</span>
          <dl class="trp-card-stats">
            <div><dt>Tropas</dt><dd>{{ fmt(army.total_troops) }}</dd></div>
            <div><dt>Fuerza</dt><dd>{{ fmt(army.total_combat_power) }}</dd></div>
            <div><dt>Moral</dt><dd :class="`lvl-${level(army.average_moral, 70, 40)}`">{{ army.average_moral }}%</dd></div>
            <div><dt>Estamina</dt><dd :class="`lvl-${level(army.min_stamina, 60, 25)}`">{{ army.min_stamina || 0 }}%</dd></div>
          </dl>
          <div class="trp-card-actions">
            <button v-for="act in actionsFor(army)" :key="act.key" type="button"
              class="trp-act" :class="`trp-act-${act.key}`"
              :disabled="act.disabled" :title="act.title" :aria-label="act.title"
              @click="act.run()">
              <span v-html="iconSvg(act.icon, 18)"></span>
            </button>
          </div>
        </li>
      </ul>
    </template>
  </div>

  <!-- Army Detail Modal (inspect + optional auto-reinforce) -->
  <ArmyDetailModal
    :show="inspectModalVisible"
    :army="inspectArmy"
    :autoReinforce="inspectAutoReinforce"
    :playerCultureId="props.playerCultureId"
    @close="inspectModalVisible = false; inspectAutoReinforce = false"
    @dismissed="(payload) => emit('armyDismissed', payload)"
    @open-character-profile="openCharacterProfile"
  />

  <!-- Character Profile Modal (hosted here to avoid nested Teleport) -->
  <CharacterProfileModal
    :show="profileShow"
    :characterId="profileCharId"
    @close="profileShow = false"
    @open-profile="(id) => { profileCharId = id; }"
  />

  <!-- Army Transfer Panel -->
  <ArmyTransferPanel
    :show="transferPanelVisible"
    :armyAId="transferArmyA?.army_id"
    :armyBId="transferArmyB"
    :h3_index="transferArmyA?.h3_index"
    :fiefName="transferArmyA?.location_name"
    @close="transferPanelVisible = false"
    @done="emit('armiesTransferred')"
  />

  <!-- Army Discharge Panel -->
  <ArmyDischargePanel
    :show="dischargePanelVisible"
    :armyId="dischargeArmy?.army_id"
    @close="dischargePanelVisible = false"
    @done="(payload) => { dischargePanelVisible = false; if (payload?.message) emit('armyDischarged', { message: payload.message, dissolved: payload.dissolved }); if (payload?.dissolved) emit('armyDismissed', { army_id: dischargeArmy?.army_id }); }"
  />
</template>

<script setup>
import { ref, computed } from 'vue';
import { cellToLatLng } from 'h3-js';
import { stopArmy, attackArmy } from '../services/mapApi.js';
import ArmyDetailModal from './ArmyDetailModal.vue';
import ArmyTransferPanel from './ArmyTransferPanel.vue';
import ArmyDischargePanel from './ArmyDischargePanel.vue';
import CharacterProfileModal from './CharacterProfileModal.vue';
import { iconSvg } from '../utils/icons.js';

const props = defineProps({
  armies: {
    type: Array,
    default: () => []
  },
  loading: {
    type: Boolean,
    default: false
  },
  playerCultureId: { type: Number, default: null },
});

const emit = defineEmits(['locate', 'armyStopped', 'armyStopFailed', 'armyAttacked', 'armyAttackFailed', 'armyDismissed', 'armiesTransferred', 'armyDischarged']);

const stoppingArmies = ref(new Set());
const attackingArmies = ref(new Set());

// Character profile modal
const profileShow   = ref(false);
const profileCharId = ref(null);
const openCharacterProfile = (id) => { profileCharId.value = id; profileShow.value = true; };

// Army detail modal
const inspectModalVisible   = ref(false);
const inspectArmy           = ref(null);
const inspectAutoReinforce  = ref(false);
const openInspect   = (army) => { inspectArmy.value = army; inspectAutoReinforce.value = false; inspectModalVisible.value = true; };
const openReinforce = (army) => { inspectArmy.value = army; inspectAutoReinforce.value = true;  inspectModalVisible.value = true; };

// Transfer panel
const transferPanelVisible = ref(false);
const transferArmyA        = ref(null);
const transferArmyB        = ref(null);

// Group armies by h3_index for co-location detection
const armiesByHex = computed(() => {
  const map = {};
  for (const a of props.armies) {
    if (!map[a.h3_index]) map[a.h3_index] = [];
    map[a.h3_index].push(a);
  }
  return map;
});

const coLocatedCount = (army) => {
  const group = armiesByHex.value[army.h3_index] || [];
  return group.filter(a => a.army_id !== army.army_id && !a.destination).length;
};

const openTransfer = (army) => {
  const group = armiesByHex.value[army.h3_index] || [];
  const others = group.filter(a => a.army_id !== army.army_id && !a.destination);
  transferArmyA.value = army;
  transferArmyB.value = others.length === 1 ? others[0].army_id : null;
  transferPanelVisible.value = true;
};

// Discharge panel
const dischargePanelVisible = ref(false);
const dischargeArmy = ref(null);

const openDischarge = (army) => {
  dischargeArmy.value = army;
  dischargePanelVisible.value = true;
};

const getReinforceTooltip = (army) => {
  if (army.fief_grace_turns > 0) return `Territorio en período de ocupación (${army.fief_grace_turns} turnos restantes)`;
  return 'Reforzar ejército con nuevas tropas';
};

const fieldArmiesCount = computed(() => props.armies.filter(a => !a.is_garrison).length);
const garrisonCount    = computed(() => props.armies.filter(a =>  a.is_garrison).length);

const totalUnits = computed(() => {
  return props.armies.reduce((sum, a) => sum + (a.total_troops || 0), 0);
});

const totalCombatPower = computed(() => {
  return props.armies.reduce((sum, a) => sum + (a.total_combat_power || 0), 0);
});

const averageMorale = computed(() => {
  if (props.armies.length === 0) return 0;
  const total = props.armies.reduce((sum, a) => sum + (a.average_moral || 0), 0);
  return Math.round(total / props.armies.length);
});

const averageMinStamina = computed(() => {
  if (props.armies.length === 0) return 0;
  const total = props.armies.reduce((sum, a) => sum + (a.min_stamina || 0), 0);
  return Math.round(total / props.armies.length);
});

const fmt = (n) => Number(n ?? 0).toLocaleString('es-ES', { useGrouping: 'always' });
const clamp = (v) => Math.max(0, Math.min(100, Number(v) || 0));

/** 'good' | 'fair' | 'poor' for a 0–100 value with two thresholds */
const level = (value, good, fair) => {
  const v = Number(value) || 0;
  if (v >= good) return 'good';
  if (v >= fair) return 'fair';
  return 'poor';
};

const formatCell = (cell) => {
  try {
    const [lat, lng] = cellToLatLng(cell);
    return `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(2)}° ${lng >= 0 ? 'E' : 'O'}`;
  } catch { return ''; }
};
const placeOf = (army) => army.location_name || formatCell(army.h3_index);

/** Most relevant situation of an army, in priority order */
const status = (army) => {
  if (army.enemy_count > 0) {
    return { key: 'enemy', text: army.enemy_count === 1 ? 'Enemigo en la casilla' : `${army.enemy_count} enemigos en la casilla` };
  }
  if (army.destination)            return { key: 'moving', text: 'En marcha' };
  if ((army.min_stamina || 0) < 25) return { key: 'tired', text: 'Agotado, descansando' };
  if (army.is_garrison)            return { key: 'idle', text: 'Acuartelado' };
  return { key: 'idle', text: 'Acampado' };
};

/** Actions available for an army, in a stable order */
const actionsFor = (army) => {
  const acts = [
    { key: 'inspect', icon: 'details',  title: 'Ver detalles', run: () => openInspect(army) },
    { key: 'locate',  icon: 'locate', title: 'Localizar en el mapa', run: () => handleLocate(army) },
  ];
  if (army.destination) {
    acts.push({ key: 'stop', icon: 'stop', title: stoppingArmies.value.has(army.army_id) ? 'Deteniendo…' : 'Detener la marcha',
      disabled: stoppingArmies.value.has(army.army_id), run: () => handleStop(army) });
  }
  if (army.enemy_count > 0) {
    acts.push({ key: 'attack', icon: 'attack', title: attackingArmies.value.has(army.army_id) ? 'Atacando…' : 'Atacar al enemigo',
      disabled: attackingArmies.value.has(army.army_id), run: () => handleAttack(army) });
  }
  if (army.is_own_fief && (army.h3_index === army.capital_h3 || army.fief_has_military)) {
    acts.push({ key: 'reinforce', icon: 'upgrade', title: getReinforceTooltip(army),
      disabled: army.fief_grace_turns > 0, run: () => openReinforce(army) });
  }
  if (coLocatedCount(army) > 0 && !army.destination) {
    const n = coLocatedCount(army);
    acts.push({ key: 'merge', icon: 'merge', title: n === 1 ? 'Unir con el ejército de esta casilla' : `Unir con ${n} ejércitos de esta casilla`,
      run: () => openTransfer(army) });
  }
  if (army.is_own_fief) {
    acts.push({ key: 'discharge', icon: 'leave', title: 'Licenciar tropas', run: () => openDischarge(army) });
  }
  return acts;
};

const handleLocate = (army) => {
  emit('locate', {
    h3_index: army.h3_index,
    army_name: army.name,
    army_id: army.army_id
  });
};

const handleStop = async (army) => {
  if (stoppingArmies.value.has(army.army_id)) return;
  stoppingArmies.value = new Set([...stoppingArmies.value, army.army_id]);
  try {
    await stopArmy(army.army_id);
    emit('armyStopped', army.army_id);
  } catch (err) {
    console.error('Error al detener ejército:', err);
    const msg = err?.response?.data?.message || 'Error al procesar la orden de detención';
    emit('armyStopFailed', msg);
  } finally {
    const next = new Set(stoppingArmies.value);
    next.delete(army.army_id);
    stoppingArmies.value = next;
  }
};

const handleAttack = async (army) => {
  if (attackingArmies.value.has(army.army_id)) return;
  attackingArmies.value = new Set([...attackingArmies.value, army.army_id]);
  try {
    const result = await attackArmy(army.army_id);
    emit('armyAttacked', result.battle);
  } catch (err) {
    console.error('Error al atacar:', err);
    const msg = err?.response?.data?.message || 'Error al procesar el ataque';
    emit('armyAttackFailed', msg);
  } finally {
    const next = new Set(attackingArmies.value);
    next.delete(army.army_id);
    attackingArmies.value = next;
  }
};
</script>

<style scoped>
.trp {
  display: flex;
  flex-direction: column;
  gap: 24px;
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  color: var(--bone);
  font-family: var(--font-text);
}

.trp-state {
  padding: 22px 24px;
  border: 1px dashed var(--umbra-line);
  border-radius: 4px;
  color: var(--stone);
  line-height: 1.5;
  max-width: 70ch;
}

.sr-only {
  position: absolute; width: 1px; height: 1px; overflow: hidden;
  clip: rect(0 0 0 0); white-space: nowrap;
}

/* Value levels */
.lvl-good { --lvl: var(--verdigris-text); color: var(--lvl); }
.lvl-fair { --lvl: var(--bronze-light); color: var(--lvl); }
.lvl-poor { --lvl: var(--minium-text); color: var(--lvl); }

/* ── Ledger ───────────────────────────────────────────────── */
.trp-ledger {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  margin: 0;
  background: var(--umbra);
  border: 1px solid var(--umbra-line);
  border-radius: 4px;
}
.ledger-item { display: flex; flex-direction: column; gap: 2px; padding: 16px 20px; min-width: 0; }
.ledger-item + .ledger-item { border-left: 1px solid var(--umbra-line); }
.ledger-item dt { font-size: 0.9rem; color: var(--stone); }
.ledger-item dd { margin: 0; }
.ledger-value { font-size: 1.5rem; font-weight: 700; line-height: 1.2; font-variant-numeric: tabular-nums; }
.ledger-note { font-size: 0.85rem; color: var(--stone); }

/* ── Table ────────────────────────────────────────────────── */
.trp-table-wrap {
  background: var(--umbra);
  border: 1px solid var(--umbra-line);
  border-radius: 4px;
  overflow-x: auto;
}
.trp-table { width: 100%; border-collapse: collapse; }
.trp-table th {
  padding: 12px 16px;
  text-align: left;
  font-size: 0.88rem;
  font-weight: 500;
  color: var(--stone);
  border-bottom: 1px solid var(--umbra-line);
  white-space: nowrap;
}
.trp-table td {
  padding: 12px 16px;
  vertical-align: middle;
  border-bottom: 1px solid rgba(90, 72, 56, 0.45);
}
.trp-table tbody tr:last-child td { border-bottom: 0; }
.trp-table tbody tr:hover { background: rgba(58, 46, 36, 0.45); }
.trp-table .num { text-align: right; font-variant-numeric: tabular-nums; font-weight: 700; }

/* Enemy on the same cell: left edge in minium */
.trp-table tr.trp-row-alert td:first-child { box-shadow: inset 3px 0 0 var(--minium); }

.trp-name {
  display: block;
  padding: 0;
  background: none;
  border: 0;
  font-family: var(--font-display);
  font-size: 1rem;
  font-weight: 600;
  color: var(--bone);
  text-align: left;
  cursor: pointer;
}
.trp-name:hover { color: var(--bronze-light); }
.trp-kind { font-size: 0.85rem; color: var(--stone); }

/* Meters */
.trp-meters { display: flex; flex-direction: column; gap: 6px; min-width: 200px; }
.trp-meter {
  display: grid;
  grid-template-columns: 64px 1fr 40px;
  align-items: center;
  gap: 8px;
  font-size: 0.85rem;
}
.trp-meter-label { color: var(--stone); }
.trp-meter-bar {
  height: 6px;
  border-radius: 3px;
  background: var(--umbra-deep);
  overflow: hidden;
}
.trp-meter-bar > span { display: block; height: 100%; border-radius: 3px; background: var(--lvl, var(--stone)); }
.trp-meter-value { color: var(--lvl); text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }

/* Situation */
.trp-status { display: block; font-size: 0.92rem; color: var(--bone); }
.trp-status-enemy  { color: var(--minium-text); font-weight: 700; }
.trp-status-moving { color: var(--bronze-light); }
.trp-status-tired  { color: var(--minium-text); }
.trp-place { display: block; font-size: 0.85rem; color: var(--stone); }

/* Actions */
.trp-actions, .trp-card-actions { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-end; }
.trp-act {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  background: transparent;
  border: 1px solid var(--umbra-line);
  border-radius: 3px;
  color: var(--bronze-light);
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}
.trp-act > span { display: inline-flex; color: var(--act, var(--bronze-light)); }
.trp-act:disabled > span { color: var(--stone); }
.trp-act:hover:not(:disabled) { border-color: var(--bronze); background: var(--umbra-light); }
.trp-act:disabled { color: var(--stone); opacity: 0.5; cursor: not-allowed; }
.trp-act-attack { --act: var(--minium-text); color: var(--minium-text); border-color: var(--minium); }
.trp-act-attack:hover:not(:disabled) { background: rgba(179, 57, 43, 0.15); border-color: var(--minium-text); }
.trp-act-discharge { --act: var(--stone); }

/* ── Mobile cards ─────────────────────────────────────────── */
.trp-cards { display: none; list-style: none; margin: 0; padding: 0; }

@media (max-width: 980px) {
  .trp-ledger { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .ledger-item + .ledger-item { border-left: 0; }
  .ledger-item { border-bottom: 1px solid var(--umbra-line); }
  .ledger-item:last-child { border-bottom: 0; }
}

@media (max-width: 768px) {
  .trp { overflow-y: visible; height: auto; gap: 16px; }
  .trp-ledger { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ledger-item { padding: 12px 14px; }
  .ledger-value { font-size: 1.2rem; }
  .trp-table-wrap { display: none; }
  .trp-cards { display: flex; flex-direction: column; gap: 10px; }
  .trp-card {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 14px;
    background: var(--umbra);
    border: 1px solid var(--umbra-line);
    border-radius: 4px;
  }
  .trp-card.trp-row-alert { border-left: 3px solid var(--minium); }
  .trp-card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
  .trp-card-stats {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
    margin: 10px 0;
  }
  .trp-card-stats dt { font-size: 0.8rem; color: var(--stone); }
  .trp-card-stats dd { margin: 0; font-weight: 700; font-variant-numeric: tabular-nums; }
  .trp-card-actions { justify-content: flex-start; }
  .trp-act { width: 40px; height: 40px; }
}
</style>
