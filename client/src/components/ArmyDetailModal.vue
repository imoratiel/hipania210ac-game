<template>
  <Teleport to="body">
    <Transition name="ard-fade">
      <div v-if="show" class="ard-backdrop" @click.self="$emit('close')">
        <div class="ard" role="dialog" aria-modal="true" aria-labelledby="ard-title" ref="admBoxRef">

          <header class="ard-head" :class="{ 'is-garrison': armyDetail?.is_garrison }">
            <div class="ard-head-main">
              <div class="ard-title-row">
                <h2 id="ard-title" class="ard-title">{{ army?.name ?? 'Ejército' }}</h2>
                <span v-if="armyDetail?.is_garrison" class="ard-tag">Guarnición</span>
              </div>
              <p v-if="commander" class="ard-commander">
                Al mando:
                <button type="button" class="ard-link" @click="openCommanderProfile">{{ commander.full_title }}</button>
                <span v-if="commander.is_captive" class="ard-tag ard-tag--bad">Cautivo</span>
              </p>
              <p v-else-if="!loading && !error" class="ard-commander">Sin comandante</p>
            </div>
            <button type="button" class="ard-close" @click="$emit('close')" aria-label="Cerrar" title="Cerrar (Escape)" v-html="iconSvg('close', 18)"></button>
          </header>

          <div class="ard-body">
            <p v-if="loading" class="ard-state">Cargando el ejército…</p>
            <p v-else-if="error" class="ard-state ard-state--err">{{ error }}</p>

            <!-- Enemy army: only what can be seen from outside -->
            <template v-else-if="isEnemy">
              <dl class="ard-ledger ard-ledger--two">
                <div>
                  <dt>Señor</dt>
                  <dd class="ard-ledger-text">
                    <span class="ard-swatch" :style="{ background: army?.player_color || 'var(--stone)' }" aria-hidden="true"></span>
                    {{ army?.player_name ?? 'Rebeldes' }}
                  </dd>
                </div>
                <div>
                  <dt>Tipo</dt>
                  <dd class="ard-ledger-text">{{ army?.is_garrison ? 'Guarnición' : 'Ejército de campo' }}</dd>
                </div>
              </dl>

              <section class="ard-section" aria-labelledby="ard-unknown-title">
                <h3 id="ard-unknown-title" class="ard-section-title">Lo que no sabes</h3>
                <dl class="ard-unknown-list">
                  <div><dt>Tropas</dt><dd>Desconocidas</dd></div>
                  <div><dt>Moral y estamina</dt><dd>Desconocidas</dd></div>
                  <div><dt>Suministros</dt><dd>Desconocidos</dd></div>
                </dl>
                <p class="ard-note">
                  Para saber qué tropas lleva, reconócelo con un ejército tuyo que tenga exploradores.
                  El informe te llegará como notificación.
                </p>
              </section>
            </template>

            <template v-else>
              <dl class="ard-ledger">
                <div>
                  <dt>Soldados</dt>
                  <dd class="ard-ledger-value">{{ fmtNum(totalTroops) }}</dd>
                </div>
                <div>
                  <dt>Oro en campaña</dt>
                  <dd class="ard-ledger-value ard-gold" :class="{ 'is-zero': !armyDetail?.gold_provisions }">{{ fmtNum(armyDetail?.gold_provisions) }}</dd>
                </div>
                <div>
                  <dt>Comida</dt>
                  <dd class="ard-ledger-value" :class="{ 'is-zero': !armyDetail?.food_provisions }">{{ fmtNum(armyDetail?.food_provisions) }}</dd>
                </div>
              </dl>

              <section class="ard-section" aria-labelledby="ard-troops-title">
                <h3 id="ard-troops-title" class="ard-section-title">Tropas</h3>
                <p v-if="!troops.length" class="ard-state">Este ejército no tiene tropas.</p>

                <ul v-else class="ard-units">
                  <li v-for="t in troops" :key="t.unit_type_id" class="ard-unit">
                    <div class="ard-unit-main">
                      <div class="ard-unit-name">
                        <span class="ard-unit-qty">{{ fmtNum(t.quantity) }}</span>
                        <span>
                          <span class="ard-unit-label">{{ t.unit_name }}</span>
                          <span class="ard-unit-class">
                            {{ unitClassLabel(t.unit_class) }}<template v-if="unitClassLabel(t.unit_class)"> · </template>ataque {{ t.attack }}
                          </span>
                        </span>
                      </div>

                      <div class="ard-meters">
                        <div class="ard-meter lvl-exp">
                          <span class="ard-meter-label">Experiencia</span>
                          <span class="ard-stars" role="img" :aria-label="`Nivel ${experienceLevel(t.experience)} de ${EXPERIENCE_MAX_LEVEL}`"
                            :title="`Nivel ${experienceLevel(t.experience)} de ${EXPERIENCE_MAX_LEVEL}`">
                            <span v-for="n in EXPERIENCE_MAX_LEVEL" :key="n" :class="n <= experienceLevel(t.experience) ? 'is-on' : 'is-off'" aria-hidden="true">★</span>
                          </span>
                        </div>
                        <div class="ard-meter" :class="`lvl-${level(t.morale, 70, 40)}`">
                          <span class="ard-meter-label">Moral</span>
                          <span class="ard-meter-bar"><span :style="{ width: clamp(t.morale) + '%' }"></span></span>
                          <span class="ard-meter-value">{{ t.morale }}%</span>
                        </div>
                        <div class="ard-meter" :class="`lvl-${level(t.stamina, 60, 25)}`">
                          <span class="ard-meter-label">Estamina</span>
                          <span class="ard-meter-bar"><span :style="{ width: clamp(t.stamina) + '%' }"></span></span>
                          <span class="ard-meter-value">{{ t.stamina }}%</span>
                        </div>
                      </div>

                      <div class="ard-unit-side">
                        <span class="ard-status" :class="t.force_rest ? 'is-rest' : 'is-ready'">{{ t.force_rest ? 'Descansando' : 'Lista' }}</span>
                        <button type="button" class="ard-btn ard-btn--quiet ard-btn--sm" @click="toggleDismiss(t)"
                          :aria-expanded="dismissOpen === t.unit_type_id">Licenciar</button>
                      </div>
                    </div>

                    <div v-if="dismissOpen === t.unit_type_id" class="ard-dismiss">
                      <label class="ard-dismiss-field">
                        <span>Cuántos</span>
                        <input v-model.number="dismissQty[t.unit_type_id]" type="number" min="1" :max="t.quantity" class="ard-input" />
                        <span class="ard-dismiss-of">de {{ fmtNum(t.quantity) }}</span>
                      </label>
                      <p class="ard-dismiss-note">
                        Volverán a ser población civil del territorio. No se puede deshacer.
                        <strong v-if="dismissSurplus[t.unit_type_id] > 0" class="ard-warn">
                          El territorio está lleno: se perderán {{ fmtNum(dismissSurplus[t.unit_type_id]) }} personas.
                        </strong>
                      </p>
                      <div class="ard-dismiss-actions">
                        <button type="button" class="ard-btn ard-btn--quiet" @click="dismissOpen = null">Cancelar</button>
                        <button type="button" class="ard-btn ard-btn--danger" :disabled="dismissing.has(t.unit_type_id)" @click="handleDismiss(t)">
                          {{ dismissing.has(t.unit_type_id) ? 'Licenciando…' : `Licenciar ${fmtNum(dismissQty[t.unit_type_id] || 0)}` }}
                        </button>
                      </div>
                      <p v-if="dismissError" class="ard-msg ard-msg--err" role="alert">{{ dismissError }}</p>
                    </div>
                  </li>
                </ul>
              </section>

              <section v-if="armyDetail?.is_own_fief" class="ard-section" ref="reinforceRef">
                <h3 class="ard-section-title">
                  <button type="button" class="ard-disclose" @click="toggleReinforce" :aria-expanded="showReinforce" :disabled="!!reinforceBlock">
                    <span class="ard-chev" :class="{ open: showReinforce }" v-html="iconSvg('chevron', 14)"></span>
                    Reforzar el ejército
                  </button>
                </h3>

                <p v-if="reinforceBlock" class="ard-note">{{ reinforceBlock }}</p>

                <div v-else-if="showReinforce" class="ard-reinforce">
                  <p class="ard-note">
                    Población que puede alistarse aquí:
                    <strong>{{ reinforcePool !== null ? fmtNum(reinforcePool) : 'calculando…' }}</strong>
                  </p>

                  <table v-if="availableUnitTypes.length" class="ard-table">
                    <thead>
                      <tr>
                        <th scope="col">Unidad</th>
                        <th scope="col">Coste por soldado</th>
                        <th scope="col" class="num">Cantidad</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="ut in availableUnitTypes" :key="ut.unit_type_id">
                        <td>
                          <span class="ard-unit-label">{{ ut.name }}</span>
                          <span class="ard-unit-class">{{ unitClassLabel(ut.unit_class) }}</span>
                        </td>
                        <td class="ard-cost">{{ costText(ut.requirements) }}</td>
                        <td class="num">
                          <label class="sr-only" :for="`ard-r-${ut.unit_type_id}`">Cantidad de {{ ut.name }}</label>
                          <input :id="`ard-r-${ut.unit_type_id}`" v-model.number="reinforceQty[ut.unit_type_id]" type="number" min="0" placeholder="0" class="ard-input" />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <p v-else class="ard-state">Cargando las unidades…</p>

                  <div class="ard-reinforce-foot">
                    <p class="ard-summary" v-if="totalReinforceQty > 0">
                      {{ fmtNum(totalReinforceQty) }} soldados nuevos por
                      <span class="ard-gold">{{ fmtNum(totalReinforceCost.gold) }} de oro</span>
                    </p>
                    <button type="button" class="ard-btn ard-btn--primary" :disabled="reinforcing || totalReinforceQty === 0" @click="handleReinforce">
                      {{ reinforcing ? 'Reforzando…' : (totalReinforceQty > 0 ? `Reforzar con ${fmtNum(totalReinforceQty)}` : 'Reforzar') }}
                    </button>
                  </div>
                  <p v-if="reinforceError" class="ard-msg ard-msg--err" role="alert">{{ reinforceError }}</p>
                </div>

                <p v-if="reinforceMsg && !showReinforce" class="ard-msg ard-msg--ok" role="status">{{ reinforceMsg }}</p>
              </section>
            </template>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, computed, watch, onUnmounted, nextTick } from 'vue';
import axios from 'axios';
import { dismissTroops, reinforceArmy, getRecruitablePool } from '../services/mapApi.js';
import { iconSvg } from '../utils/icons.js';
import { experienceLevel, EXPERIENCE_MAX_LEVEL } from '../utils/experience.js';
const API_URL = import.meta.env.VITE_API_URL ?? ''; // relative in production; see mapApi.js

const props = defineProps({
  show:            { type: Boolean, default: false },
  army:            { type: Object,  default: null  },  // datos básicos del panel (name, army_id, …)
  autoReinforce:   { type: Boolean, default: false },  // auto-abre la sección de refuerzo
  playerCultureId: { type: Number,  default: null  },
});
const emit = defineEmits(['close', 'dismissed', 'open-character-profile']);

const loading    = ref(false);
const error      = ref('');
const armyDetail = ref(null);  // army con provisiones
const troops     = ref([]);
const commander  = ref(null);  // personaje comandante del ejército
// Another player's army: the map popup already gave all the server reveals, so nothing is fetched
const isEnemy    = computed(() => props.army?.is_enemy === true);

// ── Commander profile modal ──────────────────────────────────────────────────
const openCommanderProfile = () => {
  if (!commander.value?.id) return;
  emit('open-character-profile', commander.value.id);
};
const dismissQty  = ref({});   // { [unit_type_id]: quantity }
const dismissing  = ref(new Set());
const dismissOpen  = ref(null);   // unit_type_id whose dismiss step is open
const dismissError = ref('');

// ── Reinforcement state ──────────────────────────────────────────────────────
const showReinforce   = ref(false);
const reinforceRef    = ref(null); // ref al bloque de refuerzo para scroll automático
const admBoxRef       = ref(null); // ref al contenedor scrollable del modal
const unitTypes       = ref([]);
const reinforceQty    = ref({});   // { [unit_type_id]: quantity }
const reinforcing     = ref(false);
const reinforceError  = ref('');
const reinforceMsg    = ref('');
const reinforcePool   = ref(null); // reclutas disponibles vía red de comarca

// Unit types filtered by player culture
const availableUnitTypes = computed(() => {
  if (!props.playerCultureId) return unitTypes.value;
  return unitTypes.value.filter(u => u.culture_id === props.playerCultureId);
});

// Calculates how many people would be lost per unit type if dismissed (cap overflow)
const dismissSurplus = computed(() => {
  const fiefPop = parseInt(armyDetail.value?.fief_population) || 0;
  const fiefCap = parseInt(armyDetail.value?.fief_pop_cap) || 1000;
  const result = {};
  for (const t of troops.value) {
    const qty = dismissQty.value[t.unit_type_id] ?? 1;
    result[t.unit_type_id] = Math.max(0, fiefPop + qty - fiefCap);
  }
  return result;
});

// Total gold cost for current reinforce inputs
const totalReinforceCost = computed(() => {
  const costs = { gold: 0, wood: 0, stone: 0, iron: 0 };
  for (const ut of availableUnitTypes.value) {
    const qty = parseInt(reinforceQty.value[ut.unit_type_id]) || 0;
    if (qty <= 0) continue;
    for (const req of (ut.requirements || [])) {
      if (req.resource_type === 'gold')         costs.gold  += req.amount * qty;
      else if (req.resource_type === 'wood_stored')  costs.wood  += req.amount * qty;
      else if (req.resource_type === 'stone_stored') costs.stone += req.amount * qty;
      else if (req.resource_type === 'iron_stored')  costs.iron  += req.amount * qty;
    }
  }
  return costs;
});

// Total troops being added in reinforce form
const totalReinforceQty = computed(() =>
  availableUnitTypes.value.reduce((s, ut) => s + (parseInt(reinforceQty.value[ut.unit_type_id]) || 0), 0)
);

const handleDismiss = async (troop) => {
  const qty = dismissQty.value[troop.unit_type_id] ?? 1;
  dismissError.value = '';
  if (!qty || qty <= 0 || qty > troop.quantity) {
    dismissError.value = `Elige entre 1 y ${troop.quantity}.`;
    return;
  }

  dismissing.value = new Set([...dismissing.value, troop.unit_type_id]);
  try {
    const result = await dismissTroops(props.army.army_id, troop.unit_type_id, qty);
    emit('dismissed', { message: result.message, armyDissolved: result.army_dissolved });
    dismissOpen.value = null;
    if (result.army_dissolved) {
      emit('close');
    } else {
      await fetchDetail(props.army.army_id); // refresca la tabla
    }
  } catch (err) {
    dismissError.value = err?.response?.data?.message || 'No se pudo licenciar a las tropas.';
  } finally {
    const next = new Set(dismissing.value);
    next.delete(troop.unit_type_id);
    dismissing.value = next;
  }
};

const handleReinforce = async () => {
  const units = availableUnitTypes.value
    .map(ut => ({ unit_type_id: ut.unit_type_id, quantity: parseInt(reinforceQty.value[ut.unit_type_id]) || 0 }))
    .filter(u => u.quantity > 0);

  if (units.length === 0) {
    reinforceError.value = 'Indica cuántos soldados quieres añadir.';
    return;
  }

  reinforcing.value = true;
  reinforceError.value = '';
  reinforceMsg.value = '';
  try {
    const result = await reinforceArmy(props.army.army_id, units);
    reinforceMsg.value = result.message;
    reinforceQty.value = {};
    showReinforce.value = false;
    await fetchDetail(props.army.army_id); // refresh troops table
  } catch (err) {
    reinforceError.value = err?.response?.data?.message || 'No se pudo reforzar el ejército.';
  } finally {
    reinforcing.value = false;
  }
};

const fetchUnitTypes = async () => {
  if (unitTypes.value.length > 0) return; // already loaded
  try {
    const { data } = await axios.get(`${API_URL}/api/military/unit-types`, { withCredentials: true });
    if (data.success) {
      unitTypes.value = data.unit_types || data.unitTypes || data.units || [];
      reinforceQty.value = {};
    }
  } catch (_) { /* silent */ }
};

const scrollToReinforce = () => {
  setTimeout(() => {
    if (!reinforceRef.value || !admBoxRef.value) return;
    const boxTop     = admBoxRef.value.getBoundingClientRect().top;
    const sectionTop = reinforceRef.value.getBoundingClientRect().top;
    admBoxRef.value.scrollBy({ top: sectionTop - boxTop - 8, behavior: 'smooth' });
  }, 80);
};

const toggleReinforce = () => {
  showReinforce.value = !showReinforce.value;
  reinforceError.value = '';
  reinforceMsg.value = '';
  if (showReinforce.value) {
    fetchUnitTypes();
    fetchReinforcePool();
    scrollToReinforce();
  }
};

const fetchReinforcePool = async () => {
  const h3 = armyDetail.value?.h3_index;
  if (!h3) return;
  reinforcePool.value = null;
  try {
    const data = await getRecruitablePool(h3);
    if (data?.success) reinforcePool.value = data.recruitable;
  } catch (_) { /* silent */ }
};

/** Value → level slug used by the meters (same thresholds as TroopsPanel) */
const level = (val, good, fair) => {
  const n = parseFloat(val) || 0;
  return n >= good ? 'good' : n >= fair ? 'fair' : 'poor';
};
const clamp = (v) => Math.max(0, Math.min(100, parseFloat(v) || 0));

const UNIT_CLASS_LABEL = {
  INFANTRY_1: 'Infantería ligera', INFANTRY_2: 'Infantería pesada', INFANTRY_ELITE: 'Infantería de élite',
  ARCHER_1: 'Proyectiles', ARCHER_2: 'Proyectiles', CAVALRY_1: 'Caballería ligera', CAVALRY_2: 'Caballería pesada',
  SIEGE: 'Asedio',
};
const unitClassLabel = (c) => UNIT_CLASS_LABEL[c] || '';

const RESOURCE_LABEL = { gold: 'oro', wood_stored: 'madera', stone_stored: 'piedra', iron_stored: 'hierro' };
const fmtNum = (n) => Number(n || 0).toLocaleString('es-ES', { useGrouping: 'always' });
const costText = (reqs) => (reqs && reqs.length)
  ? reqs.map(r => `${fmtNum(r.amount)} ${RESOURCE_LABEL[r.resource_type] || r.resource_type}`).join(', ')
  : 'Sin coste';

const totalTroops = computed(() => troops.value.reduce((s, t) => s + (parseInt(t.quantity) || 0), 0));

const toggleDismiss = (t) => {
  dismissError.value = '';
  dismissOpen.value = dismissOpen.value === t.unit_type_id ? null : t.unit_type_id;
};

/** Why reinforcing is blocked here, or '' if it is allowed */
const reinforceBlock = computed(() => {
  const a = armyDetail.value;
  if (!a) return '';
  if (a.fief_grace_turns > 0) {
    return `El territorio sigue ocupado (${a.fief_grace_turns === 1 ? 'falta 1 día' : `faltan ${a.fief_grace_turns} días`}). No se puede reclutar hasta que se estabilice.`;
  }
  if (a.h3_index !== a.capital_h3 && !a.fief_has_military) {
    return 'Aquí no hay un edificio militar terminado. Solo puedes reforzar en tu capital o en un territorio con cuartel o fortaleza.';
  }
  return '';
});

const fetchDetail = async (armyId) => {
  loading.value = true;
  error.value   = '';
  try {
    const { data } = await axios.get(`${API_URL}/api/military/armies/${armyId}`, { withCredentials: true });
    if (data.success) {
      armyDetail.value = data.army;
      troops.value     = data.troops;
      commander.value  = data.commander ?? null;
      // Init dismiss inputs to 1 for each unit type
      dismissQty.value = Object.fromEntries(data.troops.map(t => [t.unit_type_id, 1]));
      // Auto-expand reinforce section if requested and conditions met
      if (props.autoReinforce && data.army.is_own_fief && data.army.fief_grace_turns === 0) {
        showReinforce.value = true;
        fetchUnitTypes();
        fetchReinforcePool();
        scrollToReinforce();
      }
    } else {
      error.value = data.message || 'No se pudo cargar el ejército.';
    }
  } catch (err) {
    error.value = err?.response?.data?.message || 'No hay conexión con el servidor. Inténtalo de nuevo.';
  } finally {
    loading.value = false;
  }
};

// Fetch cuando se abre el modal
watch(() => props.show, (val) => {
  if (val && props.army?.army_id) {
    if (isEnemy.value) {
      armyDetail.value = { is_garrison: props.army.is_garrison === true };
      commander.value  = props.army.commander ?? null;
    } else {
      fetchDetail(props.army.army_id);
    }
    document.addEventListener('keydown', handleEsc);
  } else {
    document.removeEventListener('keydown', handleEsc);
    // Limpiar al cerrar
    armyDetail.value  = null;
    troops.value      = [];
    commander.value   = null;
    error.value       = '';
    showReinforce.value = false;
    dismissOpen.value   = null;
    dismissError.value  = '';
    reinforceMsg.value  = '';
    reinforceError.value = '';
  }
});

const handleEsc = (e) => { if (e.key === 'Escape') emit('close'); };
onUnmounted(() => document.removeEventListener('keydown', handleEsc));
</script>

<style scoped>
.ard-fade-enter-active, .ard-fade-leave-active { transition: opacity 0.15s; }
.ard-fade-enter-from, .ard-fade-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .ard-fade-enter-active, .ard-fade-leave-active { transition: none; } }

.ard-backdrop {
  position: fixed; inset: 0; z-index: 9500;
  display: flex; align-items: center; justify-content: center;
  padding: 24px; background: rgba(20, 15, 11, 0.72);
}
.ard {
  display: flex; flex-direction: column;
  width: 100%; max-width: 860px; max-height: min(90vh, 920px);
  background: var(--umbra); border: 1px solid var(--umbra-line); border-radius: 4px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6);
  overflow-y: auto;
  font-family: var(--font-text); color: var(--bone);
  font-variant-numeric: lining-nums;
}
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* Header */
.ard-head {
  position: sticky; top: 0; z-index: 1;
  display: flex; justify-content: space-between; align-items: flex-start; gap: 16px;
  padding: 18px 22px 14px;
  background: var(--umbra); border-bottom: 1px solid var(--umbra-line); border-top: 3px solid var(--minium);
}
.ard-head.is-garrison { border-top-color: var(--bronze); }
.ard-title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.ard-title { margin: 0; font-family: var(--font-display); font-size: 1.45rem; font-weight: 600; line-height: 1.2; color: var(--bone); }
.ard-commander { margin: 4px 0 0; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; color: var(--stone); }
.ard-link {
  padding: 0; background: none; border: 0; cursor: pointer;
  font-family: var(--font-display); font-weight: 600; font-size: 1rem; color: var(--bronze-light);
}
.ard-link:hover { text-decoration: underline; }
.ard-tag { padding: 1px 9px; border: 1px solid var(--bronze); border-radius: 10px; font-size: 0.82rem; color: var(--bronze-light); }
.ard-tag--bad { border-color: var(--minium); color: var(--minium-text); }
.ard-close {
  display: grid; place-items: center; width: 34px; height: 34px; flex-shrink: 0; padding: 0;
  background: none; border: 1px solid var(--umbra-line); border-radius: 3px; color: var(--stone); cursor: pointer;
}
.ard-close:hover { color: var(--bone); border-color: var(--bronze); }

.ard-body { padding: 18px 22px 24px; display: flex; flex-direction: column; gap: 22px; }
.ard-state { margin: 0; padding: 16px 18px; border: 1px dashed var(--umbra-line); border-radius: 4px; color: var(--stone); }
.ard-state--err { color: var(--minium-text); border-color: var(--minium); }

/* Ledger */
.ard-ledger {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 0;
  background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 4px;
}
.ard-ledger > div { padding: 12px 18px; }
.ard-ledger > div + div { border-left: 1px solid var(--umbra-line); }
.ard-ledger dt { font-size: 0.9rem; color: var(--stone); }
.ard-ledger dd { margin: 0; }
.ard-ledger-value { font-size: 1.4rem; font-weight: 700; line-height: 1.25; font-variant-numeric: tabular-nums; }
.ard-gold { color: var(--gold); }
.ard-ledger--two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.ard-ledger-text { display: flex; align-items: center; gap: 8px; font-size: 1.05rem; font-weight: 700; color: var(--bone); }
.ard-swatch { width: 12px; height: 12px; flex-shrink: 0; border-radius: 2px; border: 1px solid var(--umbra-line); }
.ard-unknown-list { margin: 0; border: 1px solid var(--umbra-line); border-radius: 4px; }
.ard-unknown-list > div { display: flex; justify-content: space-between; gap: 12px; padding: 9px 14px; }
.ard-unknown-list > div + div { border-top: 1px solid var(--umbra-line); }
.ard-unknown-list dt { color: var(--bone); }
.ard-unknown-list dd { margin: 0; color: var(--stone); font-style: italic; }
.is-zero { color: var(--stone); }

/* Sections */
.ard-section { display: flex; flex-direction: column; gap: 10px; }
.ard-section-title { margin: 0; font-family: var(--font-text); font-size: 1.05rem; font-weight: 700; color: var(--bone); }

/* Units */
.ard-units { list-style: none; margin: 0; padding: 0; border: 1px solid var(--umbra-line); border-radius: 4px; }
.ard-unit + .ard-unit { border-top: 1px solid var(--umbra-line); }
.ard-unit-main {
  display: grid; grid-template-columns: minmax(180px, 1.1fr) minmax(220px, 1.4fr) auto;
  gap: 18px; align-items: center; padding: 12px 16px;
}
.ard-unit-name { display: flex; align-items: center; gap: 12px; min-width: 0; }
.ard-unit-qty { font-size: 1.3rem; font-weight: 700; min-width: 3ch; text-align: right; font-variant-numeric: tabular-nums; }
.ard-unit-label { display: block; font-family: var(--font-display); font-weight: 600; }
.ard-unit-class { display: block; font-size: 0.85rem; color: var(--stone); }
.ard-unit-side { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
.ard-status { font-size: 0.88rem; }
.ard-status.is-ready { color: var(--verdigris-text); }
.ard-status.is-rest { color: var(--bronze-light); }

.lvl-good { --lvl: var(--verdigris-text); }
.lvl-fair { --lvl: var(--bronze-light); }
.lvl-poor { --lvl: var(--minium-text); }
.lvl-exp  { --lvl: var(--bone); }
.ard-meters { display: flex; flex-direction: column; gap: 5px; }
.ard-meter { display: grid; grid-template-columns: 84px 1fr 44px; align-items: center; gap: 8px; font-size: 0.86rem; }
.ard-meter-label { color: var(--stone); }
.ard-meter-bar { height: 6px; border-radius: 3px; background: var(--umbra-deep); overflow: hidden; }
.ard-meter-bar > span { display: block; height: 100%; border-radius: 3px; background: var(--lvl); }
.ard-stars { grid-column: 2 / 4; display: flex; gap: 2px; font-size: 1rem; line-height: 1; letter-spacing: 0; }
.ard-stars .is-on  { color: var(--bronze-light); }
.ard-stars .is-off { color: var(--umbra-line); }
.ard-meter-value { color: var(--lvl); text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }

/* Dismiss step */
.ard-dismiss {
  display: flex; flex-direction: column; gap: 10px;
  margin: 0 16px 14px; padding: 12px 14px;
  background: var(--umbra-deep); border-left: 3px solid var(--minium);
}
.ard-dismiss-field { display: flex; align-items: center; gap: 10px; color: var(--stone); }
.ard-dismiss-field > span { color: var(--stone); }
.ard-dismiss-note { margin: 0; color: var(--stone); line-height: 1.5; }
.ard-warn { display: block; color: var(--minium-text); }
.ard-dismiss-actions { display: flex; gap: 8px; flex-wrap: wrap; }

/* Controls */
.ard-input {
  width: 90px; padding: 6px 10px;
  background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 3px;
  font-family: var(--font-text); font-size: 1rem; font-weight: 700; color: var(--bone);
  font-variant-numeric: lining-nums tabular-nums;
}
.ard-input:focus { outline: 2px solid var(--bronze); outline-offset: 1px; border-color: var(--bronze); }
.ard-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  padding: 8px 16px; background: none; border: 1px solid var(--bronze); border-radius: 3px;
  font-family: var(--font-text); font-size: 0.95rem; font-weight: 700; color: var(--bronze-light); cursor: pointer; white-space: nowrap;
}
.ard-btn:hover:not(:disabled) { background: var(--umbra-light); }
.ard-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.ard-btn--sm { padding: 4px 10px; font-size: 0.88rem; }
.ard-btn--quiet { border-color: var(--umbra-line); color: var(--stone); font-weight: 500; }
.ard-btn--quiet:hover:not(:disabled) { color: var(--bone); border-color: var(--bronze); }
.ard-btn--danger { border-color: var(--minium); color: var(--minium-text); }
.ard-btn--danger:hover:not(:disabled) { background: rgba(179, 57, 43, 0.14); }
.ard-btn--primary { background: var(--bronze); color: var(--umbra-deep); }
.ard-btn--primary:hover:not(:disabled) { background: var(--bronze-light); }
.ard-close:focus-visible, .ard-btn:focus-visible, .ard-link:focus-visible, .ard-disclose:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 2px; }

/* Reinforce */
.ard-disclose {
  display: inline-flex; align-items: center; gap: 8px; padding: 0;
  background: none; border: 0; cursor: pointer;
  font-family: var(--font-text); font-size: 1.05rem; font-weight: 700; color: var(--bone);
}
.ard-disclose:hover:not(:disabled) { color: var(--bronze-light); }
.ard-disclose:disabled { cursor: default; }
.ard-chev { display: inline-flex; color: var(--stone); transition: transform 0.15s; }
.ard-chev.open { transform: rotate(90deg); }
@media (prefers-reduced-motion: reduce) { .ard-chev { transition: none; } }
.ard-note { margin: 0; padding: 10px 14px; background: var(--umbra-deep); border-left: 3px solid var(--umbra-line); color: var(--stone); line-height: 1.5; }
.ard-note strong { color: var(--bone); }
.ard-reinforce { display: flex; flex-direction: column; gap: 12px; }
.ard-table { width: 100%; border-collapse: collapse; }
.ard-table th { padding: 8px 12px; text-align: left; font-weight: 500; font-size: 0.9rem; color: var(--stone); border-bottom: 1px solid var(--umbra-line); }
.ard-table td { padding: 8px 12px; border-bottom: 1px solid rgba(90, 72, 56, 0.45); vertical-align: middle; }
.ard-table .num { text-align: right; }
.ard-cost { color: var(--stone); font-size: 0.92rem; }
.ard-reinforce-foot { display: flex; align-items: center; justify-content: flex-end; gap: 16px; flex-wrap: wrap; }
.ard-summary { margin: 0; color: var(--stone); }

.ard-msg { margin: 0; font-size: 0.95rem; }
.ard-msg--ok { color: var(--verdigris-text); }
.ard-msg--err { color: var(--minium-text); }

@media (max-width: 720px) {
  .ard-backdrop { padding: 0; }
  .ard { max-height: 100%; height: 100%; border-radius: 0; }
  .ard-head { padding: 14px 16px 12px; }
  .ard-body { padding: 14px 16px 20px; }
  .ard-ledger > div { padding: 10px 12px; }
  .ard-ledger-value { font-size: 1.15rem; }
  .ard-unit-main { grid-template-columns: 1fr auto; gap: 10px 12px; }
  .ard-meters { grid-column: 1 / -1; grid-row: 2; }
  .ard-dismiss { margin: 0 12px 12px; }
}
</style>
