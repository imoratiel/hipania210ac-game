<template>
  <div class="char-panel">

    <p v-if="loading" class="chp-state">Consultando los registros de la dinastía…</p>

    <div v-else-if="error" class="chp-state chp-state--err">
      <p>{{ error }}</p>
      <button type="button" class="chp-btn chp-btn--quiet" @click="load">Reintentar</button>
    </div>

    <div v-else-if="!living.length" class="chp-state">
      <p>Tu dinastía no tiene miembros vivos. Puedes acoger a alguien en la familia.</p>
      <button type="button" class="chp-btn chp-btn--primary" @click="openAdopt">Acoger a un miembro</button>
    </div>

    <!-- Family tree (nodes styled in DynastyNode.vue) -->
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

    <p v-if="notice" class="chp-notice" :class="notice.type === 'error' ? 'is-err' : 'is-ok'" role="status">{{ notice.text }}</p>

    <!-- Captives held by this dynasty -->
    <section v-if="captives.length > 0" class="chp-block" aria-labelledby="chp-captives">
      <h3 id="chp-captives" class="chp-block-title">Cautivos <span class="chp-count">{{ captives.length }}</span></h3>
      <ul class="chp-list">
        <li v-for="c in captives" :key="c.id" class="chp-item">
          <div class="chp-item-info">
            <span class="chp-item-name">{{ c.name }}</span>
            <span class="chp-item-meta">
              De la familia de {{ c.owner_name }} · nivel {{ Math.floor((c.level ?? 1) / 10) }}
              <template v-if="c.ransom_request_status === 'pending'"> · rescate pedido: <span class="chp-gold">{{ fmtGold(c.ransom_request_amount) }}</span></template>
            </span>
          </div>
          <span class="chp-tag" :class="c.is_imprisoned ? 'is-jail' : 'is-held'">{{ c.is_imprisoned ? 'En prisión' : 'Retenido' }}</span>
          <div class="chp-item-actions">
            <button v-if="!c.is_imprisoned" type="button" class="chp-btn chp-btn--sm" @click="openRansomModal(c)">
              {{ c.ransom_request_status === 'pending' ? 'Cambiar rescate' : 'Pedir rescate' }}
            </button>
            <button v-if="c.ransom_request_status === 'pending'" type="button" class="chp-btn chp-btn--sm chp-btn--quiet" @click="cancelCaptiveRansom(c)">Retirar la petición</button>
            <button v-if="!c.is_imprisoned" type="button" class="chp-btn chp-btn--sm chp-btn--quiet" @click="imprisonCaptive(c)" title="Hace falta un cuartel en su territorio">Encarcelar</button>
            <button v-if="c.age >= 16" type="button" class="chp-btn chp-btn--sm chp-btn--danger" @click="executeCaptive(c)">Ejecutar</button>
          </div>
        </li>
      </ul>
    </section>

    <!-- Ransoms other players ask from us -->
    <section v-if="ransomRequests.length > 0" class="chp-block" aria-labelledby="chp-ransoms">
      <h3 id="chp-ransoms" class="chp-block-title">Te piden rescate <span class="chp-count">{{ ransomRequests.length }}</span></h3>
      <ul class="chp-list">
        <li v-for="r in ransomRequests" :key="r.id" class="chp-item">
          <div class="chp-item-info">
            <span class="chp-item-name">{{ r.character_name }}</span>
            <span class="chp-item-meta">Lo retiene {{ r.captor_name }} y pide <span class="chp-gold">{{ fmtGold(r.amount) }} de oro</span></span>
          </div>
          <div class="chp-item-actions">
            <button type="button" class="chp-btn chp-btn--sm chp-btn--primary" @click="payRansomRequest(r)">Pagar</button>
            <button type="button" class="chp-btn chp-btn--sm chp-btn--quiet" @click="rejectRansomRequest(r)">Rechazar</button>
          </div>
        </li>
      </ul>
    </section>

    <!-- Assign army -->
    <div v-if="showAssignModal" class="chp-overlay" @click.self="showAssignModal = false">
      <div class="chp-dialog" role="dialog" aria-modal="true" aria-labelledby="chp-assign-title">
        <h3 id="chp-assign-title" class="chp-dialog-title">Poner al mando de un ejército</h3>
        <p class="chp-dialog-text">{{ assignChar?.name }} dirigirá el ejército que elijas.</p>
        <label for="chp-army" class="sr-only">Ejército</label>
        <select id="chp-army" v-model="selectedArmyId" class="chp-field">
          <option :value="null" disabled>Elige un ejército</option>
          <option v-for="army in armies" :key="army.army_id" :value="army.army_id">
            {{ army.name }}{{ army.location_name ? ` (${army.location_name})` : '' }}
          </option>
        </select>
        <p v-if="assignMsg" class="chp-msg" :class="assignMsg.type === 'error' ? 'is-err' : 'is-ok'">{{ assignMsg.text }}</p>
        <div class="chp-dialog-actions">
          <button type="button" class="chp-btn chp-btn--quiet" @click="showAssignModal = false">Cancelar</button>
          <button type="button" class="chp-btn chp-btn--primary" :disabled="assigningArmy || !selectedArmyId" @click="confirmAssignArmy">
            {{ assigningArmy ? 'Asignando…' : 'Dar el mando' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Adopt -->
    <div v-if="showAdoptModal" class="chp-overlay" @click.self="showAdoptModal = false">
      <div class="chp-dialog" role="dialog" aria-modal="true" aria-labelledby="chp-adopt-title">
        <h3 id="chp-adopt-title" class="chp-dialog-title">Acoger a un miembro en la familia</h3>
        <p class="chp-dialog-text">Un guerrero de noble espíritu está dispuesto a unirse a tu dinastía. A cambio pide <span class="chp-gold">100.000 de oro</span>.</p>
        <p v-if="adoptMsg" class="chp-msg" :class="adoptMsg.type === 'error' ? 'is-err' : 'is-ok'">{{ adoptMsg.text }}</p>
        <div class="chp-dialog-actions">
          <button type="button" class="chp-btn chp-btn--quiet" @click="showAdoptModal = false">Rechazar</button>
          <button type="button" class="chp-btn chp-btn--primary" :disabled="adopting" @click="confirmAdopt">
            {{ adopting ? 'Sellando el pacto…' : 'Pagar 100.000' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Ask for ransom -->
    <div v-if="showRansomModal" class="chp-overlay" @click.self="showRansomModal = false">
      <div class="chp-dialog" role="dialog" aria-modal="true" aria-labelledby="chp-ransom-title">
        <h3 id="chp-ransom-title" class="chp-dialog-title">Pedir rescate por {{ ransomTarget?.name }}</h3>
        <p class="chp-dialog-text">Su familia ({{ ransomTarget?.owner_name }}) recibirá la petición y podrá pagar o rechazarla.</p>
        <label for="chp-ransom" class="chp-label">Oro que pides</label>
        <input id="chp-ransom" v-model.number="ransomAmount" type="number" min="1" class="chp-field" />
        <p v-if="ransomMsg" class="chp-msg" :class="ransomMsg.type === 'error' ? 'is-err' : 'is-ok'">{{ ransomMsg.text }}</p>
        <div class="chp-dialog-actions">
          <button type="button" class="chp-btn chp-btn--quiet" @click="showRansomModal = false">Cancelar</button>
          <button type="button" class="chp-btn chp-btn--primary" :disabled="submittingRansom || !ransomAmount" @click="confirmRansom">
            {{ submittingRansom ? 'Enviando…' : 'Enviar la petición' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Generic confirmation -->
    <div v-if="confirmBox" class="chp-overlay" @click.self="confirmBox = null">
      <div class="chp-dialog" :class="{ 'is-danger': confirmBox.danger }" role="alertdialog" aria-modal="true" aria-labelledby="chp-confirm-title" aria-describedby="chp-confirm-text">
        <h3 id="chp-confirm-title" class="chp-dialog-title">{{ confirmBox.title }}</h3>
        <p id="chp-confirm-text" class="chp-dialog-text">{{ confirmBox.text }}</p>
        <div class="chp-dialog-actions">
          <button type="button" class="chp-btn chp-btn--quiet" @click="confirmBox = null">Cancelar</button>
          <button type="button" class="chp-btn" :class="confirmBox.danger ? 'chp-btn--danger-solid' : 'chp-btn--primary'" @click="runConfirm">{{ confirmBox.label }}</button>
        </div>
      </div>
    </div>

    <CharacterProfileModal
      :show="profileShow"
      :characterId="profileCharId"
      @close="closeProfile"
      @open-profile="(id) => { profileCharId = id; }"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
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

// Shared confirmation dialog and inline notice (replace confirm()/alert())
const confirmBox = ref(null);   // { title, text, label, danger, run }
const notice     = ref(null);   // { type, text }
const askConfirm = (opts) => { confirmBox.value = opts; };
const runConfirm = async () => {
  const box = confirmBox.value;
  confirmBox.value = null;
  if (box?.run) await box.run();
};
const showNotice = (type, text) => {
  notice.value = { type, text };
  setTimeout(() => { if (notice.value?.text === text) notice.value = null; }, 6000);
};
const fmtGold = (n) => Number(n || 0).toLocaleString('es-ES', { useGrouping: 'always' });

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
    error.value = e?.response?.data?.message ?? 'No se pudo cargar la dinastía.';
  } finally {
    loading.value = false;
  }
};

onMounted(load);

// Escape closes whichever dialog is open (topmost first)
const onKey = (e) => {
  if (e.key !== 'Escape') return;
  if (confirmBox.value) confirmBox.value = null;
  else if (showRansomModal.value) showRansomModal.value = false;
  else if (showAdoptModal.value) showAdoptModal.value = false;
  else if (showAssignModal.value) showAssignModal.value = false;
};
window.addEventListener('keydown', onKey);
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));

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
    assignMsg.value = { type: 'error', text: e?.response?.data?.message ?? 'No se pudo asignar el mando.' };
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
    adoptMsg.value = { type: 'success', text: 'Ya forma parte de tu familia.' };
    await load();
    setTimeout(() => { showAdoptModal.value = false; }, 1200);
  } catch (e) {
    adoptMsg.value = { type: 'error', text: e?.response?.data?.message ?? 'No se pudo completar la adopción.' };
  } finally {
    adopting.value = false;
  }
};

// ── Captive management ────────────────────────────────────
const executeCaptive = (c) => askConfirm({
  title: `¿Ejecutar a ${c.name}?`,
  text: `${c.name} morirá y su familia (${c.owner_name}) lo sabrá. No se puede deshacer.`,
  label: 'Ejecutar', danger: true,
  run: async () => {
    try {
      await executeCharacter(c.id);
      await load();
      emit('refresh');
    } catch (e) {
      showNotice('error', e?.response?.data?.message ?? 'No se pudo ejecutar al cautivo.');
    }
  },
});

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
    ransomMsg.value = { type: 'error', text: e?.response?.data?.message ?? 'No se pudo pedir el rescate.' };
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
    showNotice('error', e?.response?.data?.message ?? 'No se pudo encarcelar al cautivo. Hace falta un cuartel en su territorio.');
  }
};

const payRansomRequest = (r) => askConfirm({
  title: `¿Pagar el rescate de ${r.character_name}?`,
  text: `${r.captor_name} lo liberará a cambio de ${fmtGold(r.amount)} de oro de tu tesoro.`,
  label: `Pagar ${fmtGold(r.amount)}`, danger: false,
  run: async () => {
    try {
      await payRansom(r.id);
      await load();
      showNotice('success', `${r.character_name} vuelve a casa.`);
    } catch (e) {
      showNotice('error', e?.response?.data?.message ?? 'No se pudo pagar el rescate.');
    }
  },
});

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
  color: var(--bone);
  font-family: var(--font-text);
  font-variant-numeric: lining-nums;
  height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
}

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

/* ── States and notices ───────────────────────────────── */
.chp-state { display: flex; flex-direction: column; align-items: center; gap: 12px; margin: 32px 16px; padding: 20px 24px; border: 1px dashed var(--umbra-line); border-radius: 4px; color: var(--stone); text-align: center; max-width: 52ch; }
.chp-state p { margin: 0; }
.chp-state--err { color: var(--minium-text); border-color: var(--minium); }
.chp-notice { margin: 8px 0 0; padding: 8px 14px; border-left: 3px solid var(--umbra-line); background: var(--umbra); width: min(720px, 100%); }
.chp-notice.is-err { border-left-color: var(--minium); color: var(--minium-text); }
.chp-notice.is-ok { border-left-color: var(--verdigris); color: var(--verdigris-text); }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* ── Captives and ransoms ───────────────────────────────── */
.chp-block { width: min(720px, 100%); margin-top: 24px; display: flex; flex-direction: column; gap: 8px; }
.chp-block-title { margin: 0; display: flex; align-items: baseline; gap: 8px; font-family: var(--font-text); font-size: 1.05rem; font-weight: 700; color: var(--bone); }
.chp-count { font-weight: 500; color: var(--stone); }
.chp-list { list-style: none; margin: 0; padding: 0; background: var(--umbra); border: 1px solid var(--umbra-line); border-radius: 4px; }
.chp-item { display: flex; align-items: center; gap: 12px; padding: 10px 14px; flex-wrap: wrap; }
.chp-item + .chp-item { border-top: 1px solid var(--umbra-line); }
.chp-item-info { flex: 1; min-width: 180px; display: flex; flex-direction: column; }
.chp-item-name { font-family: var(--font-display); font-weight: 600; color: var(--bone); }
.chp-item-meta { font-size: 0.88rem; color: var(--stone); }
.chp-item-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.chp-tag { padding: 0 9px; border: 1px solid var(--umbra-line); border-radius: 10px; font-size: 0.82rem; color: var(--stone); }
.chp-tag.is-held { border-color: var(--bronze); color: var(--bronze-light); }
.chp-gold { color: var(--gold); font-weight: 700; }

/* ── Buttons ─────────────────────────────────────────── */
.chp-btn {
  display: inline-flex; align-items: center; justify-content: center; padding: 8px 16px;
  background: none; border: 1px solid var(--bronze); border-radius: 3px; cursor: pointer; white-space: nowrap;
  font-family: var(--font-text); font-size: 0.95rem; font-weight: 700; color: var(--bronze-light);
}
.chp-btn:hover:not(:disabled) { background: var(--umbra-light); }
.chp-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.chp-btn--sm { padding: 4px 10px; font-size: 0.88rem; }
.chp-btn--primary { background: var(--bronze); color: var(--umbra-deep); }
.chp-btn--primary:hover:not(:disabled) { background: var(--bronze-light); }
.chp-btn--quiet { border-color: var(--umbra-line); color: var(--stone); font-weight: 500; }
.chp-btn--quiet:hover:not(:disabled) { color: var(--bone); border-color: var(--bronze); }
.chp-btn--danger { border-color: var(--minium); color: var(--minium-text); }
.chp-btn--danger:hover:not(:disabled) { background: rgba(179, 57, 43, 0.14); }
.chp-btn--danger-solid { background: var(--minium); border-color: var(--minium); color: var(--bone); }
.chp-btn--danger-solid:hover:not(:disabled) { background: var(--minium); filter: brightness(1.12); }
.chp-btn:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 2px; }

/* ── Dialogs ───────────────────────────────────────────── */
.chp-overlay { position: fixed; inset: 0; z-index: 9600; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(20, 15, 11, 0.72); }
.chp-dialog {
  width: 100%; max-width: 440px; padding: 20px 22px; display: flex; flex-direction: column; gap: 10px;
  background: var(--umbra); border: 1px solid var(--umbra-line); border-top: 3px solid var(--bronze); border-radius: 4px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6); font-family: var(--font-text);
}
.chp-dialog.is-danger { border-top-color: var(--minium); }
.chp-dialog-title { margin: 0; font-family: var(--font-text); font-size: 1.12rem; font-weight: 700; color: var(--bone); }
.chp-dialog-text { margin: 0; color: var(--stone); line-height: 1.5; }
.chp-label { font-weight: 700; color: var(--bone); }
.chp-field {
  padding: 8px 12px; background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 3px;
  font-family: var(--font-text); font-size: 1rem; color: var(--bone); font-variant-numeric: lining-nums tabular-nums;
}
.chp-field:focus { outline: 2px solid var(--bronze); outline-offset: 1px; border-color: var(--bronze); }
.chp-msg { margin: 0; }
.chp-msg.is-ok { color: var(--verdigris-text); }
.chp-msg.is-err { color: var(--minium-text); }
.chp-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; margin-top: 6px; }
</style>
