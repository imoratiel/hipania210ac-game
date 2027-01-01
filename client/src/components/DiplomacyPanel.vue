<template>
  <div class="diplomacy-panel">

    <div class="dip-tabs" role="tablist" aria-label="Diplomacia">
      <button
        v-for="tab in tabs" :key="tab.id"
        type="button" role="tab"
        class="dip-tab"
        :class="{ 'is-active': activeTab === tab.id }"
        :aria-selected="activeTab === tab.id"
        @click="activeTab = tab.id"
      >
        {{ tab.label }}
        <span v-if="tab.id === 'pending' && pending.length" class="dip-badge">{{ pending.length }}</span>
      </button>
    </div>

    <p v-if="errorMsg" class="dip-error" role="alert">{{ errorMsg }}</p>

    <!-- Active treaties -->
    <div v-if="activeTab === 'active'" class="dip-section" role="tabpanel">
      <p v-if="loading" class="dip-empty">Consultando los archivos…</p>
      <div v-else-if="relations.length === 0" class="dip-empty">
        <p>No tienes ningún tratado en vigor.</p>
        <button type="button" class="dip-btn" @click="activeTab = 'propose'">Proponer un tratado</button>
      </div>
      <ul v-else class="dip-list">
        <li v-for="rel in relations" :key="rel.relation_id" class="dip-card" :class="`is-${toneOf(rel.type_code)}`">
          <div class="dip-card-head">
            <span class="dip-card-icon" aria-hidden="true" v-html="typeIcon(rel.type_code)"></span>
            <div class="dip-card-title">
              <span class="dip-card-type">{{ rel.type_name }}</span>
              <span class="dip-card-partner">con {{ rel.from_player_id === myPlayerId ? rel.to_name : rel.from_name }}</span>
            </div>
          </div>
          <p class="dip-oath">{{ rel.oath }}</p>
          <ul v-if="rel.days_active != null || rel.effective_rate || rel.terms_fixed_pay || rel.expires_at_turn" class="dip-facts">
            <li v-if="rel.days_active != null">{{ treatyAge(rel.days_active) }}</li>
            <li v-if="rel.effective_rate">{{ (rel.effective_rate * 100).toFixed(0) }}% de los ingresos</li>
            <li v-if="rel.terms_fixed_pay"><span class="dip-gold">{{ fmtGold(rel.terms_fixed_pay) }} de oro</span> al mes</li>
            <li v-if="rel.expires_at_turn">Vence en el turno {{ rel.expires_at_turn }}</li>
          </ul>
          <details v-if="treatyInfo(rel.type_code)" class="dip-terms">
            <summary>Detalles</summary>
            <p class="dip-terms-desc">{{ treatyInfo(rel.type_code).desc }}</p>
            <dl class="dip-terms-list">
              <dt>Duración</dt><dd>{{ treatyInfo(rel.type_code).duration }}</dd>
              <dt>Ruptura</dt><dd>{{ treatyInfo(rel.type_code).breaking }}</dd>
              <dt>Implica</dt><dd>{{ treatyInfo(rel.type_code).implies }}</dd>
            </dl>
          </details>
          <div class="dip-actions">
            <!-- War: it ends only through a peace both sides accept -->
            <template v-if="rel.type_code === 'guerra'">
              <template v-if="rel.peace_proposed_by === myPlayerId">
                <span class="dip-locked">Has propuesto la paz. Esperando su respuesta.</span>
                <button type="button" class="dip-btn dip-btn--quiet" :disabled="peaceBusy === rel.relation_id" @click="withdrawPeace(rel)">
                  {{ peaceBusy === rel.relation_id ? 'Retirando…' : 'Retirar la propuesta' }}
                </button>
              </template>
              <template v-else-if="rel.peace_proposed_by">
                <span class="dip-locked">Te ha propuesto la paz.</span>
                <button type="button" class="dip-btn dip-btn--primary" @click="activeTab = 'pending'">Ver la propuesta</button>
              </template>
              <button v-else type="button" class="dip-btn" :disabled="peaceBusy === rel.relation_id" @click="proposePeace(rel)">
                {{ peaceBusy === rel.relation_id ? 'Enviando…' : 'Proponer la paz' }}
              </button>
            </template>
            <template v-else-if="rel.can_break">
              <template v-if="confirmingBreak === rel.relation_id">
                <span class="dip-confirm-text">¿Romper este tratado? La otra parte lo sabrá.</span>
                <button type="button" class="dip-btn dip-btn--quiet" @click="confirmingBreak = null">Cancelar</button>
                <button type="button" class="dip-btn dip-btn--danger-solid" :disabled="breaking === rel.relation_id" @click="doBreak(rel)">
                  {{ breaking === rel.relation_id ? 'Rompiendo…' : 'Romper' }}
                </button>
              </template>
              <button v-else type="button" class="dip-btn dip-btn--danger" @click="confirmingBreak = rel.relation_id">Romper el tratado</button>
            </template>
            <span v-else class="dip-locked">No se puede romper por voluntad propia</span>
          </div>
        </li>
      </ul>
    </div>

    <!-- Received proposals -->
    <div v-if="activeTab === 'pending'" class="dip-section" role="tabpanel">
      <p v-if="loading" class="dip-empty">Consultando los archivos…</p>
      <p v-else-if="pending.length === 0" class="dip-empty">Nadie te ha propuesto nada por ahora.</p>
      <ul v-else class="dip-list">
        <li v-for="rel in pending" :key="rel.relation_id" class="dip-card is-pending">
          <div class="dip-card-head">
            <span class="dip-card-icon" aria-hidden="true" v-html="typeIcon(rel.type_code)"></span>
            <div class="dip-card-title">
              <span class="dip-card-type">{{ rel.type_name }}</span>
              <span class="dip-card-partner">propuesto por {{ rel.from_name }}</span>
            </div>
          </div>
          <p class="dip-oath">{{ rel.oath }}</p>
          <ul v-if="rel.effective_rate || rel.terms_fixed_pay || rel.terms_duration_months" class="dip-facts">
            <li v-if="rel.effective_rate">{{ (rel.effective_rate * 100).toFixed(0) }}% de tus ingresos</li>
            <li v-if="rel.terms_fixed_pay"><span class="dip-gold">{{ fmtGold(rel.terms_fixed_pay) }} de oro</span> al mes</li>
            <li v-if="rel.terms_duration_months">Durante {{ rel.terms_duration_months }} meses</li>
          </ul>
          <details v-if="treatyInfo(rel.type_code)" class="dip-terms">
            <summary>Detalles</summary>
            <p class="dip-terms-desc">{{ treatyInfo(rel.type_code).desc }}</p>
            <dl class="dip-terms-list">
              <dt>Duración</dt><dd>{{ treatyInfo(rel.type_code).duration }}</dd>
              <dt>Ruptura</dt><dd>{{ treatyInfo(rel.type_code).breaking }}</dd>
              <dt>Implica</dt><dd>{{ treatyInfo(rel.type_code).implies }}</dd>
            </dl>
          </details>
          <div class="dip-actions">
            <button type="button" class="dip-btn dip-btn--quiet" :disabled="breaking === rel.relation_id || accepting === rel.relation_id" @click="doBreak(rel)">
              {{ breaking === rel.relation_id ? 'Rechazando…' : 'Rechazar' }}
            </button>
            <button type="button" class="dip-btn dip-btn--primary" :disabled="accepting === rel.relation_id || breaking === rel.relation_id" @click="doAccept(rel)">
              {{ accepting === rel.relation_id ? 'Aceptando…' : (rel.type_code === 'paz' ? 'Aceptar la paz' : 'Aceptar') }}
            </button>
          </div>
        </li>
      </ul>
    </div>

    <!-- Propose -->
    <div v-if="activeTab === 'propose'" class="dip-section" role="tabpanel">
      <form class="dip-form" @submit.prevent="doPropose">

        <fieldset class="dip-group">
          <legend class="dip-label">Tipo de tratado</legend>
          <div class="dip-types" role="radiogroup">
            <button
              v-for="t in availableTypes"
              :key="t.id"
              type="button" role="radio"
              class="dip-type"
              :class="[`is-${toneOf(t.code)}`, { 'is-selected': form.type_code === t.code }]"
              :aria-checked="form.type_code === t.code"
              :title="typeTooltip(t)"
              @click="selectType(t)"
            >
              <span class="dip-type-icon" aria-hidden="true" v-html="typeIcon(t.code, 22)"></span>
              <span class="dip-type-name">{{ typeLabel(t) }}</span>
            </button>
          </div>
        </fieldset>

        <div class="dip-group">
          <label for="dip-player" class="dip-label">Destinatario</label>
          <div class="dip-search">
            <input
              id="dip-player"
              v-model="playerSearch"
              type="text"
              class="dip-input"
              :class="{ 'is-chosen': selectedPlayer }"
              placeholder="Escribe al menos dos letras del linaje"
              autocomplete="off"
              @input="onPlayerSearchInput"
            />
            <button v-if="selectedPlayer" class="dip-clear" type="button" @click="clearPlayer" aria-label="Quitar destinatario" v-html="iconSvg('close', 16)"></button>
            <div v-if="playerResults.length" class="dip-dropdown">
              <button v-for="p in playerResults" :key="p.player_id" type="button" class="dip-option" @click="selectPlayer(p)">
                <span class="dip-option-name">{{ p.name }}</span>
                <span class="dip-option-user">{{ p.username }}</span>
              </button>
            </div>
            <div v-else-if="searchingPlayer" class="dip-dropdown"><span class="dip-dropdown-note">Buscando…</span></div>
            <div v-else-if="playerSearch.length >= 2 && !selectedPlayer" class="dip-dropdown"><span class="dip-dropdown-note">Ningún linaje coincide</span></div>
          </div>
        </div>

        <template v-if="selectedType">
          <template v-if="form.type_code === 'tributo'">
            <div class="dip-group">
              <label for="dip-rate" class="dip-label">Tasa de tributo <span class="dip-hint">entre 5 y 10%</span></label>
              <div class="dip-slider-row">
                <input id="dip-rate" type="range" v-model.number="form.terms_rate_pct" min="5" max="10" step="1" class="dip-slider" />
                <span class="dip-slider-val">{{ form.terms_rate_pct }}%</span>
              </div>
            </div>
            <div class="dip-group">
              <label for="dip-dur" class="dip-label">Duración <span class="dip-hint">entre 12 y 120 meses</span></label>
              <div class="dip-slider-row">
                <input id="dip-dur" type="range" v-model.number="form.terms_duration_months" min="12" max="120" step="6" class="dip-slider" />
                <span class="dip-slider-val">{{ form.terms_duration_months }} meses ({{ Math.round(form.terms_duration_months / 12) }} {{ Math.round(form.terms_duration_months / 12) === 1 ? 'año' : 'años' }})</span>
              </div>
            </div>
          </template>

          <template v-if="form.type_code === 'mercenariado'">
            <div class="dip-group">
              <label for="dip-pay" class="dip-label">Pago mensual en oro <span class="dip-hint">mínimo 100</span></label>
              <input id="dip-pay" type="number" v-model.number="form.terms_fixed_pay" class="dip-input dip-input--num" min="100" step="100" />
            </div>
            <div class="dip-group">
              <label for="dip-dur2" class="dip-label">Duración <span class="dip-hint">entre 6 y 24 meses</span></label>
              <div class="dip-slider-row">
                <input id="dip-dur2" type="range" v-model.number="form.terms_duration_months" min="6" max="24" step="3" class="dip-slider" />
                <span class="dip-slider-val">{{ form.terms_duration_months }} meses</span>
              </div>
            </div>
          </template>
        </template>

        <blockquote v-if="selectedType && selectedPlayer" class="dip-oath-preview">
          <span class="dip-label">Lo que jurarás</span>
          <p>{{ resolveOath(selectedType.oath_payer_template, 'ti', selectedPlayer.name) }}</p>
        </blockquote>

        <div v-if="selectedType && treatyInfo(selectedType.code)" class="dip-terms dip-terms--open">
          <p class="dip-terms-desc">{{ treatyInfo(selectedType.code).desc }}</p>
          <dl class="dip-terms-list">
            <dt>Duración</dt><dd>{{ treatyInfo(selectedType.code).duration }}</dd>
            <dt>Ruptura</dt><dd>{{ treatyInfo(selectedType.code).breaking }}</dd>
            <dt>Implica</dt><dd>{{ treatyInfo(selectedType.code).implies }}</dd>
          </dl>
        </div>

        <p v-if="proposeError" class="dip-msg is-err" role="alert">{{ proposeError }}</p>
        <p v-if="proposeOk" class="dip-msg is-ok" role="status">{{ proposeOk }}</p>

        <div class="dip-form-foot">
          <button
            type="submit"
            class="dip-btn"
            :class="form.type_code === 'guerra' ? 'dip-btn--danger-solid' : 'dip-btn--primary'"
            :disabled="!form.type_code || !form.to_player_id || proposing"
          >
            {{ proposing ? 'Enviando…' : (form.type_code === 'guerra' ? 'Declarar la guerra' : 'Enviar la propuesta') }}
          </button>
        </div>
      </form>
    </div>

  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import {
  getMyRelations, getPendingRelations, getRelationTypes,
  proposeRelation, acceptRelation, breakRelation, searchPlayers,
} from '@/services/mapApi.js';
import { iconSvg } from '../utils/icons.js';
import { formatGameSpan } from '../utils/gameTime.js';

const props = defineProps({
  myPlayerId:    { type: Number, required: true },
  myCultureId:   { type: Number, default: null },
});

const emit = defineEmits(['refresh']);

// ── Estado ────────────────────────────────────────────────────
const tabs = [
  { id: 'active',  label: 'Estado de mi facción' },
  { id: 'pending', label: 'Propuestas recibidas' },
  { id: 'propose', label: 'Proponer un tratado' },
];
const activeTab   = ref('active');
const loading     = ref(false);
const errorMsg    = ref('');
const relations   = ref([]);
const pending     = ref([]);
const types       = ref([]);
const breaking    = ref(null);
const accepting   = ref(null);
const proposing   = ref(false);
const proposeError = ref('');
const proposeOk    = ref('');
const peaceBusy   = ref(null);   // war relation_id whose peace proposal is being sent or withdrawn
const confirmingBreak = ref(null);   // relation_id awaiting inline confirmation

const form = ref({
  type_code:             null,
  to_player_id:          null,
  terms_rate_pct:        5,
  terms_duration_months: 12,
  terms_fixed_pay:       500,
});

// ── Búsqueda de jugador ────────────────────────────────────────
const playerSearch    = ref('');
const playerResults   = ref([]);
const selectedPlayer  = ref(null);  // { player_id, name }
const searchingPlayer = ref(false);

let searchTimer = null;
async function onPlayerSearchInput() {
  selectedPlayer.value = null;
  form.value.to_player_id = null;
  clearTimeout(searchTimer);
  if (playerSearch.value.length < 2) { playerResults.value = []; return; }
  searchTimer = setTimeout(async () => {
    searchingPlayer.value = true;
    try {
      const res = await searchPlayers(playerSearch.value);
      playerResults.value = res.players ?? [];
    } finally {
      searchingPlayer.value = false;
    }
  }, 300);
}

function selectPlayer(p) {
  selectedPlayer.value = p;
  form.value.to_player_id = p.player_id;
  playerSearch.value = p.name;
  playerResults.value = [];
}

function clearPlayer() {
  selectedPlayer.value = null;
  form.value.to_player_id = null;
  playerSearch.value = '';
  playerResults.value = [];
}

// ── Computed ──────────────────────────────────────────────────
const selectedType = computed(() => types.value.find(t => t.code === form.value.type_code) ?? null);

const availableTypes = computed(() => types.value.filter(t => {
  if (t.code === 'paz') return false; // proposed from the war card, not from this form
  if (!t.creator_cultures || t.creator_cultures.length === 0) return true;
  return props.myCultureId !== null && t.creator_cultures.includes(props.myCultureId);
}));

// ── Carga inicial ─────────────────────────────────────────────
onMounted(async () => {
  await Promise.all([loadRelations(), loadTypes()]);
});

watch(activeTab, async (tab) => {
  if (tab === 'active')  await loadRelations();
  if (tab === 'pending') await loadRelations();
});

async function loadRelations() {
  loading.value = true;
  errorMsg.value = '';
  try {
    const [myRes, pendRes] = await Promise.all([getMyRelations(), getPendingRelations()]);
    relations.value = myRes.relations  ?? [];
    pending.value   = pendRes.pending  ?? [];
  } catch {
    errorMsg.value = 'No se pudieron cargar los tratados.';
  } finally {
    loading.value = false;
  }
}

async function loadTypes() {
  try {
    const res = await getRelationTypes();
    types.value = res.types ?? [];
  } catch {
    errorMsg.value = 'No se pudieron cargar los tipos de tratado.';
  }
}

// ── Acciones ──────────────────────────────────────────────────
async function doAccept(rel) {
  accepting.value = rel.relation_id;
  errorMsg.value  = '';
  try {
    await acceptRelation(rel.relation_id);
    await loadRelations();
    activeTab.value = 'active';
  } catch (e) {
    errorMsg.value = e?.response?.data?.message ?? 'No se pudo aceptar el tratado.';
  } finally {
    accepting.value = null;
  }
}

async function doBreak(rel) {
  confirmingBreak.value = null;
  breaking.value = rel.relation_id;
  errorMsg.value = '';
  try {
    await breakRelation(rel.relation_id);
    await loadRelations();
  } catch (e) {
    errorMsg.value = e?.response?.data?.message ?? 'No se pudo romper el tratado.';
  } finally {
    breaking.value = null;
  }
}

async function proposePeace(war) {
  peaceBusy.value = war.relation_id;
  errorMsg.value  = '';
  try {
    const enemyId = war.from_player_id === props.myPlayerId ? war.to_player_id : war.from_player_id;
    await proposeRelation({ to_player_id: enemyId, type_code: 'paz' });
    await loadRelations();
  } catch (e) {
    errorMsg.value = e?.response?.data?.message ?? 'No se pudo proponer la paz.';
  } finally {
    peaceBusy.value = null;
  }
}

async function withdrawPeace(war) {
  peaceBusy.value = war.relation_id;
  errorMsg.value  = '';
  try {
    await breakRelation(war.peace_relation_id);
    await loadRelations();
  } catch (e) {
    errorMsg.value = e?.response?.data?.message ?? 'No se pudo retirar la propuesta.';
  } finally {
    peaceBusy.value = null;
  }
}

async function doPropose() {
  proposeError.value = '';
  proposeOk.value    = '';
  proposing.value    = true;
  try {
    const payload = {
      type_code:    form.value.type_code,
      to_player_id: form.value.to_player_id,
    };
    if (form.value.type_code === 'tributo') {
      payload.terms_rate            = form.value.terms_rate_pct / 100;
      payload.terms_duration_months = form.value.terms_duration_months;
    }
    if (form.value.type_code === 'mercenariado') {
      payload.terms_fixed_pay       = form.value.terms_fixed_pay;
      payload.terms_duration_months = form.value.terms_duration_months;
    }
    const res = await proposeRelation(payload);
    proposeOk.value = `Propuesta de ${res.type_name} enviada. Aparecerá en sus propuestas recibidas.`;
    form.value.to_player_id = null;
    form.value.type_code    = null;
    selectedPlayer.value    = null;
    playerSearch.value      = '';
    playerResults.value     = [];
  } catch (e) {
    proposeError.value = e?.response?.data?.message ?? 'No se pudo enviar la propuesta.';
  } finally {
    proposing.value = false;
  }
}

function selectType(t) {
  form.value.type_code           = t.code;
  form.value.terms_rate_pct      = 5;
  form.value.terms_duration_months = t.code === 'mercenariado' ? 6 : 12;
  form.value.terms_fixed_pay     = 500;
  proposeError.value = '';
  proposeOk.value    = '';
}

// ── Helpers UI ────────────────────────────────────────────────
function resolveOath(template, payerName, receiverName) {
  if (!template) return '';
  return template.replace('{payer}', payerName).replace('{receiver}', receiverName);
}

const TYPE_LABELS = {
  devotio:      'Jurar lealtad',
  clientela:    'Pedir protección',
  hospitium:    'Hospitium',
  rehenes:      'Exigir rehenes',
  mercenariado: 'Contratar mercenarios',
  alianza:      'Firmar alianza',
  tributo:      'Exigir tributo',
  guerra:       'Declarar la guerra',
  paz:          'Proponer la paz',
};

function typeLabel(t) {
  return TYPE_LABELS[t.code] ?? t.name;
}

const TYPE_ICONS = {
  devotio:      'commander',
  clientela:    'garrison',
  hospitium:    'diplomacy',
  rehenes:      'join',
  mercenariado: 'troops',
  alianza:      'merge',
  tributo:      'economy',
  guerra:       'attack',
  paz:          'diplomacy',
};
function typeIcon(code, size = 20) {
  return iconSvg(TYPE_ICONS[code] ?? 'orders', size);
}

// Accent per treaty family: war is red, friendly pacts verdigris, the rest bronze
function toneOf(code) {
  if (code === 'guerra') return 'war';
  if (code === 'alianza' || code === 'hospitium') return 'friend';
  return 'bond';
}
const fmtGold = (n) => Number(n || 0).toLocaleString('es-ES', { useGrouping: 'always' });

const TREATY_INFO = {
  devotio: {
    desc:     'Juramento sagrado de fidelidad personal al servicio de un caudillo. El devoto combate bajo su mando y obtiene +5% de ataque y defensa en batalla.',
    duration: 'Indefinida, hasta la muerte del devoto o del caudillo.',
    breaking: 'Irrevocable. Ninguna de las partes puede romperlo unilateralmente.',
    implies:  'El devoto pierde autonomía militar y queda vinculado al caudillo. El caudillo debe honrar y proteger al devoto.',
  },
  clientela: {
    desc:     'El cliente se pone bajo la protección de un patrón poderoso. A cambio, cede el 10% de sus ingresos mensuales como señal de dependencia.',
    duration: 'Indefinida mientras ambas partes cumplan.',
    breaking: 'Solo el cliente puede romperlo unilateralmente. El patrón no puede expulsarlo.',
    implies:  'El patrón se compromete a defender al cliente militarmente. El cliente no puede atacar al patrón.',
  },
  hospitium: {
    desc:     'Hospitalidad y amistad mutua entre dos casas. No implica tributo ni obediencia militar, solo respeto y cooperación informal.',
    duration: 'Indefinida. Sin fecha de caducidad.',
    breaking: 'Cualquiera de las partes puede romperlo libremente.',
    implies:  'Libre paso de mensajeros y comerciantes. Acuerdo informal de no agresión. Puede firmarse con múltiples jugadores.',
  },
  rehenes: {
    desc:     'Una parte entrega rehenes en garantía de su lealtad. El custodio percibe el 2% de los ingresos mensuales del retenido como compensación.',
    duration: 'Definida por las partes al firmar.',
    breaking: 'Solo el custodio puede liberarlos. El retenido no puede romper el acuerdo.',
    implies:  'El retenido no puede declarar guerra al custodio mientras dure el acuerdo. El impago de la garantía constituye traición.',
  },
  mercenariado: {
    desc:     'Contrato militar por el que una facción provee tropas a otra a cambio de un pago mensual fijo acordado de antemano.',
    duration: 'Definida (6–24 meses según contrato).',
    breaking: 'Ambas partes pueden romperlo. Se rescinde automáticamente por impago.',
    implies:  'El mercenario provee tropas bajo el mando del contratante. El impago genera penalizaciones diplomáticas.',
  },
  alianza: {
    desc:     'Pacto militar entre iguales. Las tropas de ambos jugadores se combinan en combate y comparten victorias y territorio.',
    duration: 'Indefinida mientras ninguna parte la rompa.',
    breaking: 'Cualquiera de las partes puede romperla en cualquier momento.',
    implies:  'Obligación mutua de defensa. Sin tributo entre aliados. Ninguno puede atacar al otro mientras dure.',
  },
  tributo: {
    desc:     'El tributario paga un porcentaje de sus ingresos (5–10%) al exactor durante el periodo pactado. Señal de sometimiento político.',
    duration: 'Definida (12–120 meses). Expira automáticamente.',
    breaking: 'Cualquiera puede romperlo, pero hacerlo otorga a la otra parte un casus belli legítimo.',
    implies:  'El exactor puede declarar guerra si hay impago. El tributario queda políticamente subordinado durante la vigencia.',
  },
  guerra: {
    desc:     'Estado de guerra abierta declarada formalmente. Habilita el combate sin restricciones, el saqueo y la conquista de territorios.',
    duration: 'Indefinida, hasta que se firme la paz.',
    breaking: 'No se puede romper. Solo termina si un bando propone la paz y el otro la acepta.',
    implies:  'Bloquea la firma de nuevos tratados con el bloque enemigo. Libre combate y saqueo. No hay paso seguro.',
  },
  paz: {
    desc:     'Propuesta para terminar la guerra entre los dos señores.',
    duration: 'Si se acepta, la guerra termina en el acto. No deja tregua: se puede volver a atacar, con la pérdida de reputación habitual.',
    breaking: 'Quien la propone puede retirarla mientras no tenga respuesta; quien la recibe puede rechazarla.',
    implies:  'Firmar la paz no cuesta reputación.',
  },
};

// Game time since the treaty started
function treatyAge(days) {
  const d = Math.max(0, Math.floor(Number(days) || 0));
  return d === 0 ? 'Firmado hoy' : `Desde hace ${formatGameSpan(d)}`;
}

function treatyInfo(code) {
  return TREATY_INFO[code] ?? null;
}

function typeTooltip(t) {
  const info = treatyInfo(t.code);
  return info ? info.desc : '';
}
</script>

<style scoped>
.diplomacy-panel {
  display: flex; flex-direction: column; height: 100%;
  color: var(--bone); font-family: var(--font-text); font-variant-numeric: lining-nums;
}

/* ── Tabs ── */
.dip-tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--umbra-line); flex-shrink: 0; padding: 0 12px; overflow-x: auto; }
.dip-tab {
  display: inline-flex; align-items: center; gap: 8px; padding: 12px 14px; margin-bottom: -1px;
  background: none; border: none; border-bottom: 2px solid transparent; cursor: pointer; white-space: nowrap;
  font-family: var(--font-text); font-size: 1rem; font-weight: 500; color: var(--stone);
}
.dip-tab:hover { color: var(--bone); }
.dip-tab.is-active { color: var(--bone); font-weight: 700; border-bottom-color: var(--bronze); }
.dip-tab:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: -2px; }
.dip-badge { min-width: 20px; padding: 0 6px; border-radius: 10px; background: var(--bronze); color: var(--umbra-deep); font-size: 0.8rem; font-weight: 700; text-align: center; }

/* ── Sections ── */
.dip-section { flex: 1; overflow-y: auto; padding: 16px; }
.dip-section > * { max-width: 760px; margin-left: auto; margin-right: auto; }
.dip-empty { display: flex; flex-direction: column; align-items: center; gap: 12px; margin-top: 40px; color: var(--stone); text-align: center; }
.dip-empty p { margin: 0; }
.dip-error { margin: 12px 16px 0; padding: 8px 14px; border-left: 3px solid var(--minium); background: var(--umbra); color: var(--minium-text); }

/* ── Treaty cards ── */
.dip-list { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.dip-card {
  --tone: var(--bronze);
  display: flex; flex-direction: column; gap: 8px; padding: 14px 16px;
  background: var(--umbra); border: 1px solid var(--umbra-line); border-left: 3px solid var(--tone); border-radius: 4px;
}
.dip-card.is-friend { --tone: var(--verdigris); }
.dip-card.is-war { --tone: var(--minium); }
.dip-card.is-pending { --tone: var(--bronze-light); }
.dip-card-head { display: flex; align-items: center; gap: 12px; }
.dip-card-icon { display: inline-flex; color: var(--tone); }
.dip-card.is-friend .dip-card-icon { color: var(--verdigris-text); }
.dip-card.is-war .dip-card-icon { color: var(--minium-text); }
.dip-card-title { display: flex; flex-direction: column; }
.dip-card-type { font-family: var(--font-display); font-size: 1.05rem; font-weight: 600; color: var(--bone); }
.dip-card-partner { color: var(--stone); }
.dip-oath { margin: 0; color: var(--bone); font-style: italic; line-height: 1.45; }
.dip-facts { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px 18px; color: var(--stone); font-size: 0.92rem; }
.dip-gold { color: var(--gold); font-weight: 700; }

.dip-terms { border-top: 1px solid var(--umbra-line); padding-top: 8px; }
.dip-terms summary { cursor: pointer; color: var(--bronze-light); font-weight: 700; font-size: 0.92rem; width: fit-content; }
.dip-terms summary:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 2px; }
.dip-terms-desc { margin: 8px 0; color: var(--bone); line-height: 1.5; max-width: 68ch; }
.dip-terms-list { display: grid; grid-template-columns: max-content 1fr; gap: 4px 14px; margin: 0; font-size: 0.92rem; }
.dip-terms-list dt { color: var(--stone); }
.dip-terms-list dd { margin: 0; color: var(--bone); line-height: 1.45; }
.dip-terms--open { padding: 12px 14px; border: 1px solid var(--umbra-line); border-radius: 4px; background: var(--umbra); }
.dip-terms--open .dip-terms-desc { margin-top: 0; }

.dip-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
.dip-confirm-text { flex: 1; min-width: 180px; color: var(--minium-text); }
.dip-locked { color: var(--stone); font-size: 0.9rem; }

/* ── Buttons ── */
.dip-btn {
  display: inline-flex; align-items: center; justify-content: center; padding: 8px 16px;
  background: none; border: 1px solid var(--bronze); border-radius: 3px; cursor: pointer; white-space: nowrap;
  font-family: var(--font-text); font-size: 0.95rem; font-weight: 700; color: var(--bronze-light);
}
.dip-btn:hover:not(:disabled) { background: var(--umbra-light); }
.dip-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.dip-btn:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 2px; }
.dip-btn--primary { background: var(--bronze); color: var(--umbra-deep); }
.dip-btn--primary:hover:not(:disabled) { background: var(--bronze-light); }
.dip-btn--quiet { border-color: var(--umbra-line); color: var(--stone); font-weight: 500; }
.dip-btn--quiet:hover:not(:disabled) { color: var(--bone); border-color: var(--bronze); }
.dip-btn--danger { border-color: var(--minium); color: var(--minium-text); }
.dip-btn--danger:hover:not(:disabled) { background: rgba(179, 57, 43, 0.14); }
.dip-btn--danger-solid { background: var(--minium); border-color: var(--minium); color: var(--bone); }
.dip-btn--danger-solid:hover:not(:disabled) { background: var(--minium); filter: brightness(1.12); }

/* ── Propose form ── */
.dip-form { display: flex; flex-direction: column; gap: 18px; }
.dip-group { display: flex; flex-direction: column; gap: 8px; border: none; margin: 0; padding: 0; min-width: 0; }
.dip-label { padding: 0; font-weight: 700; color: var(--bone); }
.dip-hint { font-weight: 400; color: var(--stone); margin-left: 6px; }
.dip-types { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; }
.dip-type {
  --tone: var(--bronze);
  display: flex; align-items: center; gap: 10px; padding: 10px 12px; text-align: left;
  background: var(--umbra); border: 1px solid var(--umbra-line); border-radius: 3px; cursor: pointer;
  font-family: var(--font-text); font-size: 0.95rem; color: var(--bone);
}
.dip-type.is-friend { --tone: var(--verdigris); }
.dip-type.is-war { --tone: var(--minium); }
.dip-type-icon { display: inline-flex; color: var(--stone); }
.dip-type:hover { border-color: var(--tone); }
.dip-type.is-selected { border-color: var(--tone); box-shadow: inset 3px 0 0 var(--tone); background: var(--umbra-light); font-weight: 700; }
.dip-type.is-selected .dip-type-icon { color: var(--bronze-light); }
.dip-type.is-friend.is-selected .dip-type-icon { color: var(--verdigris-text); }
.dip-type.is-war.is-selected .dip-type-icon { color: var(--minium-text); }
.dip-type:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 2px; }

.dip-input {
  width: 100%; box-sizing: border-box; padding: 9px 12px;
  background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 3px;
  font-family: var(--font-text); font-size: 1rem; color: var(--bone);
}
.dip-input::placeholder { color: var(--stone); opacity: 0.8; }
.dip-input:focus { outline: 2px solid var(--bronze); outline-offset: 1px; border-color: var(--bronze); }
.dip-input.is-chosen { border-color: var(--verdigris); padding-right: 40px; }
.dip-input--num { max-width: 200px; font-variant-numeric: lining-nums tabular-nums; }
.dip-search { position: relative; }
.dip-clear {
  position: absolute; right: 6px; top: 50%; transform: translateY(-50%);
  display: inline-flex; padding: 4px; background: none; border: none; border-radius: 3px; cursor: pointer; color: var(--stone);
}
.dip-clear:hover { color: var(--bone); background: var(--umbra-light); }
.dip-dropdown {
  position: absolute; top: calc(100% + 4px); left: 0; right: 0; z-index: 100; max-height: 220px; overflow-y: auto;
  background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 3px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
}
.dip-option {
  display: flex; justify-content: space-between; align-items: baseline; gap: 8px; width: 100%; padding: 9px 12px;
  background: none; border: none; border-bottom: 1px solid var(--umbra-line); cursor: pointer; text-align: left;
  font-family: var(--font-text); color: var(--bone);
}
.dip-option:last-child { border-bottom: none; }
.dip-option:hover, .dip-option:focus-visible { background: var(--umbra-light); outline: none; }
.dip-option-name { font-size: 1rem; }
.dip-option-user { font-size: 0.85rem; color: var(--stone); }
.dip-dropdown-note { display: block; padding: 10px 12px; color: var(--stone); }

.dip-slider-row { display: flex; align-items: center; gap: 12px; }
.dip-slider { flex: 1; accent-color: var(--bronze); }
.dip-slider-val { min-width: 90px; color: var(--bone); font-weight: 700; white-space: nowrap; font-variant-numeric: lining-nums tabular-nums; }

.dip-oath-preview { margin: 0; padding: 12px 16px; border-left: 3px solid var(--bronze); background: var(--umbra); }
.dip-oath-preview p { margin: 4px 0 0; font-style: italic; line-height: 1.5; color: var(--bone); }

.dip-msg { margin: 0; }
.dip-msg.is-err { color: var(--minium-text); }
.dip-msg.is-ok { color: var(--verdigris-text); }
.dip-form-foot { display: flex; justify-content: flex-end; }

@media (max-width: 600px) {
  .dip-section { padding: 12px; }
  .dip-types { grid-template-columns: 1fr 1fr; }
  .dip-terms-list { grid-template-columns: 1fr; }
  .dip-terms-list dd { margin-bottom: 4px; }
  .dip-form-foot .dip-btn { width: 100%; }
}
</style>
