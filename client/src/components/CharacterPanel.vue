<template>
  <div class="char-panel">

    <!-- Loading -->
    <div v-if="loading" class="char-loading">
      <div class="char-spinner"></div>
      <p>Consultando los registros de la dinastía...</p>
    </div>

    <!-- Error -->
    <div v-else-if="error" class="char-error">
      <p>⚠️ {{ error }}</p>
      <button class="char-btn char-btn-secondary" @click="load">Reintentar</button>
    </div>

    <!-- Empty -->
    <div v-else-if="!living.length" class="char-empty">
      <p>No tienes personajes activos.</p>
      <button class="char-btn char-btn-primary" @click="openAdopt">Adoptar un miembro</button>
    </div>

    <!-- ── FAMILY TREE (real parentage) ─────────────────── -->
    <div v-else class="stemma">
      <ul class="stemma-forest">
        <DynastyNode
          v-for="root in familyTree"
          :key="root.char.id"
          :node="root"
          :armies="armies"
          :busy="assigningArmy"
          :can-adopt="canAdopt"
          @open-profile="openProfile"
          @focus-hex="(h) => emit('focus-hex', h)"
          @set-heir="setHeir"
          @assign-army="openAssignArmy"
          @remove-commander="removeCommander"
          @adopt="openAdopt"
        />
      </ul>
    </div>

    <!-- ── ASSIGN ARMY MODAL ───────────────────────────── -->
    <div v-if="showAssignModal" class="char-modal-overlay" @click.self="showAssignModal = false">
      <div class="char-modal">
        <h3 class="char-modal-title">⚔️ Asignar a Ejército</h3>
        <p class="char-modal-sub">{{ assignChar?.name }} liderará el ejército seleccionado</p>
        <select v-model="selectedArmyId" class="char-modal-select">
          <option :value="null" disabled>Seleccionar ejército...</option>
          <option
            v-for="army in armies"
            :key="army.army_id"
            :value="army.army_id"
          >
            {{ army.name }} — {{ army.location_name || army.h3_index }}
          </option>
        </select>
        <div v-if="assignMsg" class="char-modal-msg" :class="assignMsg.type">{{ assignMsg.text }}</div>
        <div class="char-modal-actions">
          <button class="char-btn char-btn-secondary" @click="showAssignModal = false">Cancelar</button>
          <button
            class="char-btn char-btn-primary"
            :disabled="assigningArmy || !selectedArmyId"
            @click="confirmAssignArmy"
          >
            {{ assigningArmy ? 'Asignando...' : 'Asignar' }}
          </button>
        </div>
      </div>
    </div>

    <!-- ── ADOPT MODAL ─────────────────────────────────── -->
    <div v-if="showAdoptModal" class="char-modal-overlay" @click.self="showAdoptModal = false">
      <div class="char-modal">
        <h3 class="char-modal-title">⚔️ Incorporar a tu Familia</h3>
        <p class="char-modal-sub">Hemos encontrado un guerrero de noble espíritu que podría incorporarse a nuestra familia. Nos exige <strong>100.000 monedas de oro</strong>. ¿Aceptas?</p>
        <div v-if="adoptMsg" class="char-modal-msg" :class="adoptMsg.type">{{ adoptMsg.text }}</div>
        <div class="char-modal-actions">
          <button class="char-btn char-btn-secondary" @click="showAdoptModal = false">Rechazar</button>
          <button
            class="char-btn char-btn-primary"
            :disabled="adopting"
            @click="confirmAdopt"
          >
            {{ adopting ? 'Sellando el pacto...' : 'Aceptar' }}
          </button>
        </div>
      </div>
    </div>

    <!-- ── CHARACTER PROFILE MODAL ───────────────────────── -->
    <CharacterProfileModal
      :show="profileShow"
      :characterId="profileCharId"
      @close="closeProfile"
      @open-profile="(id) => { profileCharId.value = id; }"
    />

    <!-- ── RANSOM MODAL ───────────────────────────────────── -->
    <div v-if="showRansomModal" class="char-modal-overlay" @click.self="showRansomModal = false">
      <div class="char-modal">
        <h3 class="char-modal-title">💰 Solicitar Rescate</h3>
        <p class="char-modal-sub">Define la cantidad de oro que solicitas por <strong>{{ ransomTarget?.name }}</strong></p>
        <input
          v-model.number="ransomAmount"
          type="number"
          min="1"
          placeholder="Cantidad de oro..."
          class="char-modal-input"
        />
        <div v-if="ransomMsg" class="char-modal-msg" :class="ransomMsg.type">{{ ransomMsg.text }}</div>
        <div class="char-modal-actions">
          <button class="char-btn char-btn-secondary" @click="showRansomModal = false">Cancelar</button>
          <button
            class="char-btn char-btn-primary"
            :disabled="submittingRansom || !ransomAmount"
            @click="confirmRansom"
          >
            {{ submittingRansom ? 'Enviando...' : 'Solicitar' }}
          </button>
        </div>
      </div>
    </div>

    <!-- ── SECCIÓN CAUTIVOS ─────────────────────────────── -->
    <div v-if="captives.length > 0" class="captives-section">
      <div class="captives-title">⛓️ Cautivos ({{ captives.length }})</div>
      <div v-for="c in captives" :key="c.id" class="captive-card">
        <div class="captive-info">
          <span class="captive-name">{{ c.name }}</span>
          <span class="captive-meta">{{ c.owner_name }} · Nv.{{ Math.floor((c.level ?? 1) / 10) }}</span>
          <span v-if="c.is_imprisoned" class="captive-badge badge-imprisoned">🔒 Encarcelado</span>
          <span v-else class="captive-badge badge-captive">⛓️ Cautivo</span>
        </div>
        <div class="captive-actions">
          <button
            v-if="!c.is_imprisoned"
            class="char-btn char-btn-small char-btn-secondary"
            @click="openRansomModal(c)"
            :title="c.ransom_request_status === 'pending' ? 'Actualizar rescate' : 'Solicitar rescate'"
          >
            {{ c.ransom_request_status === 'pending' ? `💰 ${c.ransom_request_amount?.toLocaleString('es-ES')}` : '💰 Rescate' }}
          </button>
          <button
            v-if="c.ransom_request_status === 'pending'"
            class="char-btn char-btn-small char-btn-secondary"
            @click="cancelCaptiveRansom(c)"
            title="Cancelar solicitud de rescate"
          >✕</button>
          <button
            v-if="!c.is_imprisoned"
            class="char-btn char-btn-small char-btn-secondary"
            @click="imprisonCaptive(c)"
            title="Encarcelar (requiere cuartel en este territorio)"
          >🔒 Encarcelar</button>
          <button
            v-if="c.age >= 16"
            class="char-btn char-btn-small char-btn-danger"
            @click="executeCaptive(c)"
            title="Ejecutar al personaje"
          >☠️</button>
        </div>
      </div>
    </div>

    <!-- ── SECCIÓN RESCATES RECIBIDOS ──────────────────── -->
    <div v-if="ransomRequests.length > 0" class="captives-section">
      <div class="captives-title">💰 Solicitudes de Rescate ({{ ransomRequests.length }})</div>
      <div v-for="r in ransomRequests" :key="r.id" class="captive-card">
        <div class="captive-info">
          <span class="captive-name">{{ r.character_name }}</span>
          <span class="captive-meta">De: {{ r.captor_name }} · {{ r.amount.toLocaleString('es-ES') }} oro</span>
        </div>
        <div class="captive-actions">
          <button class="char-btn char-btn-small char-btn-primary" @click="payRansomRequest(r)">💰 Pagar</button>
          <button class="char-btn char-btn-small char-btn-secondary" @click="rejectRansomRequest(r)">✕ Rechazar</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import {
  getMyCharacters,
  setCharacterHeir,
  assignArmyCommander,
  removeArmyCommander,
  adoptCharacter,
  getMyCaptives,
  getPendingRansomRequests,
  executeCharacter,
  requestRansom,
  cancelRansom,
  imprisonCharacter,
  payRansom,
  rejectRansom,
} from '@/services/mapApi.js';
import CharacterProfileModal from './CharacterProfileModal.vue';
import DynastyNode from './DynastyNode.vue';

const props = defineProps({
  armies: { type: Array, default: () => [] },
});

const emit = defineEmits(['refresh', 'focus-hex']);

// ── State ───────────────────────────────────────────────
const characters  = ref([]);
const loading     = ref(false);
const error       = ref(null);

// ── Profile modal ────────────────────────────────────────
const profileShow    = ref(false);
const profileCharId  = ref(null);

const openProfile = (char) => {
  profileCharId.value = char.id;
  profileShow.value   = true;
};
const closeProfile = () => {
  profileShow.value  = false;
  profileCharId.value = null;
};

// Cautivos y rescates
const captives          = ref([]);
const ransomRequests    = ref([]);
const showRansomModal   = ref(false);
const ransomTarget      = ref(null);
const ransomAmount      = ref(null);
const submittingRansom  = ref(false);
const ransomMsg         = ref(null);

const showAssignModal = ref(false);
const assignChar      = ref(null);
const selectedArmyId  = ref(null);
const assigningArmy   = ref(false);
const assignMsg       = ref(null);

const showAdoptModal = ref(false);
const adopting       = ref(false);
const adoptMsg       = ref(null);

// ── Computed ─────────────────────────────────────────────
/** Living members (dead characters stay in the list only as ancestors) */
const living = computed(() => characters.value.filter(c => (c.health ?? 0) > 0));

const adultCount = computed(() => living.value.filter(c => c.age >= 16).length);
const canAdopt   = computed(() => adultCount.value < 3);

/**
 * Builds the family tree from real parentage.
 * Living members hang from their actual parent; dead ancestors are kept only
 * where they join two or more living branches. Adopted members (no parent)
 * hang from the head of the family.
 * @returns {Array<{char:Object, kids:Array, dead:boolean, adopted:boolean}>} roots
 */
const familyTree = computed(() => {
  const byId   = new Map(characters.value.map(c => [c.id, c]));
  const leader = living.value.find(c => c.is_main_character) ?? null;
  const isAdopted = c => !c.is_main_character && c.parent_character_id == null;

  // Every living member plus all of their known ancestors
  const included = new Set();
  for (const c of living.value) {
    if (isAdopted(c) && leader) continue;
    let cur = c;
    while (cur && !included.has(cur.id)) {
      included.add(cur.id);
      cur = byId.get(cur.parent_character_id);
    }
  }

  const nodes = new Map();
  const nodeOf = (c) => {
    if (!nodes.has(c.id)) nodes.set(c.id, { char: c, kids: [], dead: (c.health ?? 0) <= 0, adopted: false });
    return nodes.get(c.id);
  };
  let roots = [];
  for (const id of included) {
    const c = byId.get(id);
    const parent = byId.get(c.parent_character_id);
    if (parent && included.has(parent.id)) nodeOf(parent).kids.push(nodeOf(c));
    else roots.push(nodeOf(c));
  }
  if (leader) {
    for (const c of living.value.filter(isAdopted)) {
      nodeOf(leader).kids.push({ ...nodeOf(c), adopted: true });
    }
  }

  // Drop dead ancestors that do not join branches (a single line of descent)
  const trim = (node) => {
    while (node.dead && node.kids.length === 1) node = node.kids[0];
    node.kids = node.kids.map(trim);
    return node;
  };
  roots = roots.map(trim);

  // Order: heir first, then older before younger
  const sortKids = (node) => {
    node.kids.sort((a, b) => (b.char.is_heir - a.char.is_heir) || (b.char.age - a.char.age));
    node.kids.forEach(sortKids);
  };
  roots.forEach(sortKids);
  // The branch holding the head of the family goes first
  const holdsLeader = (n) => n.char.is_main_character || n.kids.some(holdsLeader);
  return roots.sort((a, b) => holdsLeader(b) - holdsLeader(a));
});

// ── Load ─────────────────────────────────────────────────
const load = async () => {
  loading.value = true;
  error.value   = null;
  try {
    const [data, captivesData, ransomData] = await Promise.all([
      getMyCharacters(),
      getMyCaptives().catch(() => ({ captives: [] })),
      getPendingRansomRequests().catch(() => ({ requests: [] })),
    ]);
    characters.value  = data.characters ?? [];
    captives.value    = captivesData.captives ?? [];
    ransomRequests.value = ransomData.requests ?? [];
  } catch (e) {
    error.value = e?.response?.data?.message ?? 'Error al cargar personajes';
  } finally {
    loading.value = false;
  }
};

onMounted(load);

// ── Set heir ─────────────────────────────────────────────
const setHeir = async (char) => {
  try {
    await setCharacterHeir(char.id);
    await load();
  } catch (e) { /* noop */ }
};

// ── Assign army ──────────────────────────────────────────
const openAssignArmy = (char) => {
  assignChar.value      = char;
  selectedArmyId.value  = null;
  assignMsg.value       = null;
  showAssignModal.value = true;
};

const confirmAssignArmy = async () => {
  if (!selectedArmyId.value) return;
  assigningArmy.value = true;
  assignMsg.value     = null;
  try {
    await assignArmyCommander(selectedArmyId.value, assignChar.value.id);
    assignMsg.value = { type: 'success', text: 'Comandante asignado.' };
    await load();
    emit('refresh');
    setTimeout(() => { showAssignModal.value = false; }, 1000);
  } catch (e) {
    assignMsg.value = { type: 'error', text: e?.response?.data?.message ?? 'Error al asignar comandante' };
  } finally {
    assigningArmy.value = false;
  }
};

const removeCommander = async (char) => {
  assigningArmy.value = true;
  try {
    await removeArmyCommander(char.army_id);
    await load();
    emit('refresh');
  } catch (e) { /* noop */ }
  finally { assigningArmy.value = false; }
};

// ── Adopt ─────────────────────────────────────────────────
const openAdopt = () => {
  adoptMsg.value       = null;
  showAdoptModal.value = true;
};

const confirmAdopt = async () => {
  adopting.value = true;
  adoptMsg.value = null;
  try {
    await adoptCharacter('');
    adoptMsg.value = { type: 'success', text: 'Adopción completada.' };
    await load();
    setTimeout(() => { showAdoptModal.value = false; }, 1200);
  } catch (e) {
    adoptMsg.value = { type: 'error', text: e?.response?.data?.message ?? 'Error al adoptar' };
  } finally {
    adopting.value = false;
  }
};

// ── Captive management ────────────────────────────────────
const executeCaptive = async (c) => {
  if (!confirm(`¿Ejecutar a ${c.name}? Esta acción es irreversible.`)) return;
  try {
    await executeCharacter(c.id);
    await load();
  } catch (e) {
    alert(e?.response?.data?.message ?? 'Error al ejecutar el personaje');
  }
};

const openRansomModal = (c) => {
  ransomTarget.value  = c;
  ransomAmount.value  = c.ransom_request_amount ?? null;
  ransomMsg.value     = null;
  showRansomModal.value = true;
};

const confirmRansom = async () => {
  if (!ransomAmount.value || ransomAmount.value <= 0) return;
  submittingRansom.value = true;
  ransomMsg.value = null;
  try {
    await requestRansom(ransomTarget.value.id, ransomAmount.value);
    ransomMsg.value = { type: 'success', text: 'Solicitud enviada.' };
    await load();
    setTimeout(() => { showRansomModal.value = false; }, 1000);
  } catch (e) {
    ransomMsg.value = { type: 'error', text: e?.response?.data?.message ?? 'Error al solicitar rescate' };
  } finally {
    submittingRansom.value = false;
  }
};

const cancelCaptiveRansom = async (c) => {
  try {
    await cancelRansom(c.id);
    await load();
  } catch (e) { /* noop */ }
};

const imprisonCaptive = async (c) => {
  try {
    await imprisonCharacter(c.id);
    await load();
  } catch (e) {
    alert(e?.response?.data?.message ?? 'Error al encarcelar el personaje');
  }
};

const payRansomRequest = async (r) => {
  if (!confirm(`¿Pagar ${r.amount.toLocaleString('es-ES')} oro por ${r.character_name}?`)) return;
  try {
    await payRansom(r.id);
    await load();
  } catch (e) {
    alert(e?.response?.data?.message ?? 'Error al pagar el rescate');
  }
};

const rejectRansomRequest = async (r) => {
  try {
    await rejectRansom(r.id);
    await load();
  } catch (e) { /* noop */ }
};
</script>

<style scoped>
/* ── Panel base ──────────────────────────────────────── */
.char-panel {
  padding: 0.75rem 0.5rem;
  color: #e9dcc4;
  height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.char-loading, .char-error, .char-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  padding: 3rem 1rem;
  color: #a89070;
}

.char-spinner {
  width: 28px;
  height: 28px;
  border: 2px solid #4a3520;
  border-top-color: #b8863b;
  border-radius: 50%;
  animation: char-spin 0.8s linear infinite;
}
@keyframes char-spin { to { transform: rotate(360deg); } }

/* ── Family tree container (nodes are styled in DynastyNode.vue) ── */
.stemma {
  width: 100%;
  padding: 12px 0 8px;
  overflow-x: auto;
}
.stemma-forest {
  display: flex;
  justify-content: center;
  gap: 24px;
  width: max-content;
  min-width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
}
@media (max-width: 640px) {
  .stemma { overflow-x: visible; }
  .stemma-forest { flex-direction: column; width: 100%; gap: 16px; }
}

/* ── Buttons ─────────────────────────────────────────── */
.char-btn {
  padding: 0.3rem 0.65rem;
  border-radius: 4px;
  border: none;
  cursor: pointer;
  font-size: 0.75rem;
  font-weight: 600;
  transition: opacity 0.15s, transform 0.1s;
}

.char-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.char-btn:not(:disabled):hover { opacity: 0.85; transform: translateY(-1px); }

.char-btn-primary {
  background: linear-gradient(135deg, #b8863b, #9a7a3a);
  color: #1a1008;
}

.char-btn-secondary {
  background: rgba(184, 134, 59,0.15);
  border: 1px solid rgba(184, 134, 59,0.3);
  color: #b8863b;
}

.char-btn-xs { padding: 0.18rem 0.45rem; font-size: 0.68rem; }

/* ── Modals ──────────────────────────────────────────── */
.char-modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
}

.char-modal {
  background: #1e1208;
  border: 1px solid rgba(184, 134, 59,0.35);
  border-radius: 10px;
  padding: 1.4rem;
  width: 320px;
  max-width: 90vw;
}

.char-modal-title {
  font-size: 0.95rem;
  color: #e9dcc4;
  margin: 0 0 0.25rem;
}

.char-modal-sub {
  font-size: 0.75rem;
  color: #a89070;
  margin: 0 0 0.7rem;
}

.char-modal-input, .char-modal-select {
  width: 100%;
  padding: 0.45rem 0.55rem;
  background: rgba(0,0,0,0.3);
  border: 1px solid rgba(184, 134, 59,0.3);
  border-radius: 5px;
  color: #e9dcc4;
  font-size: 0.82rem;
  outline: none;
  box-sizing: border-box;
  margin-bottom: 0.5rem;
}

.char-modal-input:focus, .char-modal-select:focus { border-color: rgba(184, 134, 59,0.6); }
.char-modal-select option { background: #1e1208; color: #e9dcc4; }

.char-modal-msg {
  font-size: 0.75rem;
  padding: 0.25rem 0.5rem;
  border-radius: 4px;
  margin-bottom: 0.5rem;
}

.char-modal-msg.success { background: rgba(107,203,119,0.15); color: #6bcb77; }
.char-modal-msg.error   { background: rgba(255,107,107,0.15); color: #e07a63; }

.char-modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 0.5rem;
}

/* ── Cautivos ─────────────────────────────────────────── */
.captives-section {
  margin-top: 1.2rem;
  border-top: 1px solid rgba(184, 134, 59,0.25);
  padding-top: 0.9rem;
}

.captives-title {
  font-size: 0.8rem;
  font-weight: 700;
  color: #b8863b;
  margin-bottom: 0.6rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.captive-card {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  background: rgba(0,0,0,0.25);
  border: 1px solid rgba(184, 134, 59,0.2);
  border-radius: 6px;
  padding: 0.5rem 0.65rem;
  margin-bottom: 0.5rem;
}

.captive-info {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.captive-name {
  font-size: 0.82rem;
  font-weight: 600;
  color: #e9dcc4;
}

.captive-meta {
  font-size: 0.72rem;
  color: #9b8f7d;
}

.captive-badge {
  font-size: 0.68rem;
  padding: 1px 6px;
  border-radius: 10px;
  font-weight: 600;
}

.badge-captive    { background: rgba(239,68,68,0.15); color: #e07a63; }
.badge-imprisoned { background: rgba(107,114,128,0.2); color: #9b8f7d; }

.captive-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.char-btn-small { padding: 0.2rem 0.45rem; font-size: 0.7rem; }

.char-btn-danger {
  background: rgba(239,68,68,0.2);
  color: #e07a63;
  border: 1px solid rgba(239,68,68,0.3);
}
.char-btn-danger:not(:disabled):hover { background: rgba(239,68,68,0.35); }
</style>
