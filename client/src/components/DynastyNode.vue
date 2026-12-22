<template>
  <li class="stm-node" :class="{ 'stm-node-vacant-host': showAdopt }">
    <!-- Deceased ancestor kept only to join living branches -->
    <article v-if="node.dead" class="stm-person stm-dead">
      <button type="button" class="stm-card" @click="emit('open-profile', c)" :title="`Ver ficha de ${c.name}`">
        <span class="stm-text">
          <span class="stm-name">{{ c.name }} <span aria-hidden="true">†</span></span>
          <span class="stm-role">Fallecido</span>
        </span>
      </button>
    </article>

    <article v-else class="stm-person" :class="personClass">
      <button type="button" class="stm-card" @click="emit('open-profile', c)" :title="`Ver ficha de ${c.name}`">
        <span class="stm-sigil" aria-hidden="true">{{ initial }}</span>
        <span class="stm-text">
          <span class="stm-name">{{ c.name }}</span>
          <span class="stm-role">{{ roleLabel }}</span>
          <span class="stm-meta">{{ metaLabel }}</span>
          <span v-if="c.is_captive" class="stm-status stm-status-captive">Cautivo</span>
          <span v-else-if="c.army_id" class="stm-status">
            <span v-html="iconSvg('attack', 14)"></span>{{ armyLabel }}
          </span>
        </span>
      </button>
      <div v-if="actionsVisible" class="stm-actions">
        <button v-if="c.is_main_character && c.h3_index" type="button" class="stm-action"
          @click="emit('focus-hex', c.h3_index)">Ver en el mapa</button>
        <button v-if="!c.is_main_character && !c.is_heir" type="button" class="stm-action"
          @click="emit('set-heir', c)">Designar {{ c.gender === 'F' ? 'heredera' : 'heredero' }}</button>
        <button v-if="c.army_id" type="button" class="stm-action" :disabled="busy"
          @click="emit('remove-commander', c)">Retirar del ejército</button>
        <button v-else type="button" class="stm-action" :disabled="busy || !armies.length"
          @click="emit('assign-army', c)">Asignar a un ejército</button>
      </div>
    </article>

    <ul v-if="node.kids.length || showAdopt" class="stm-children">
      <DynastyNode
        v-for="kid in node.kids"
        :key="kid.char.id"
        :node="kid"
        :armies="armies"
        :busy="busy"
        :can-adopt="canAdopt"
        v-on="relay"
      />
      <li v-if="showAdopt" class="stm-node stm-vacant">
        <button type="button" class="stm-vacant-card" @click="emit('adopt')">
          <span class="stm-vacant-sigil" aria-hidden="true">+</span>
          <span class="stm-text">
            <span class="stm-name">Adoptar un miembro</span>
            <span class="stm-meta"><span class="stm-gold">100.000</span> de oro</span>
          </span>
        </button>
      </li>
    </ul>
  </li>
</template>

<script setup>
import { computed } from 'vue';
import { iconSvg } from '../utils/icons.js';

defineOptions({ name: 'DynastyNode' });

const props = defineProps({
  /** { char, kids: Node[], dead: boolean, adopted: boolean } */
  node:     { type: Object,  required: true },
  armies:   { type: Array,   default: () => [] },
  busy:     { type: Boolean, default: false },
  canAdopt: { type: Boolean, default: false },
});
const emit = defineEmits(['open-profile', 'focus-hex', 'set-heir', 'assign-army', 'remove-commander', 'adopt']);

// Pass child events straight up the tree
const relay = {
  'open-profile':     (c) => emit('open-profile', c),
  'focus-hex':        (h) => emit('focus-hex', h),
  'set-heir':         (c) => emit('set-heir', c),
  'assign-army':      (c) => emit('assign-army', c),
  'remove-commander': (c) => emit('remove-commander', c),
  'adopt':            ()  => emit('adopt'),
};

const c = computed(() => props.node.char);
const showAdopt = computed(() => props.canAdopt && c.value.is_main_character);
const actionsVisible = computed(() => c.value.age >= 16 && !c.value.is_captive);

const initial = computed(() => (c.value.name ?? '?').trim().charAt(0).toUpperCase());

const roleLabel = computed(() => {
  const ch = c.value;
  if (ch.is_main_character) return 'Cabeza de la familia';
  if (ch.is_heir)           return ch.gender === 'F' ? 'Heredera' : 'Heredero';
  if (props.node.adopted)   return ch.gender === 'F' ? 'Adoptada' : 'Adoptado';
  if (ch.age < 16)          return 'Menor de edad';
  return 'Miembro de la familia';
});

const metaLabel = computed(() => (c.value.age >= 16
  ? `${c.value.age} años, nivel ${Math.floor((c.value.level ?? 1) / 10)}`
  : `${c.value.age} años`));

const armyLabel = computed(() => {
  const army = props.armies.find(a => a.army_id === c.value.army_id);
  return army ? `Al mando de ${army.name}` : 'Al mando de un ejército';
});

const personClass = computed(() => {
  if (c.value.is_main_character) return 'stm-leader';
  if (c.value.is_heir)           return 'stm-heir';
  if (c.value.age < 16)          return 'stm-child';
  return 'stm-adult';
});
</script>

<style>
/* Not scoped: the tree nests this component inside itself and the
   connectors depend on parent/child selectors across levels. */

/* ── Connectors ───────────────────────────────────────────────────────
   Each node draws half a top rule on each side plus a drop to its card,
   so the horizontal rule always runs from the first to the last sibling;
   each children list draws the stem up to its parent card. */
.stm-children {
  --stm-drop: 22px;
  position: relative;
  display: flex;
  justify-content: center;
  list-style: none;
  margin: 0;
  padding: var(--stm-drop) 0 0;
}
.stm-children::before {
  content: '';
  position: absolute;
  top: 0;
  left: 50%;
  height: var(--stm-drop);
  border-left: 1px solid var(--umbra-line);
}

.stm-node {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0 8px;
}
.stm-children > .stm-node { padding-top: var(--stm-drop); }
.stm-children > .stm-node::before,
.stm-children > .stm-node::after {
  content: '';
  position: absolute;
  top: 0;
  right: 50%;
  width: 50%;
  height: var(--stm-drop);
  border-top: 1px solid var(--umbra-line);
}
.stm-children > .stm-node::after { right: auto; left: 50%; border-left: 1px solid var(--umbra-line); }
.stm-children > .stm-node:first-child::before,
.stm-children > .stm-node:last-child::after { border-top: 0; }
.stm-children > .stm-node:only-child::before { display: none; }
.stm-children > .stm-vacant::before { border-top-style: dashed; }
.stm-children > .stm-vacant::after { border-left-style: dashed; }

/* ── Person card ─────────────────────────────────────────────────── */
.stm-person {
  width: 184px;
  display: flex;
  flex-direction: column;
  background: var(--umbra);
  border: 1px solid var(--umbra-line);
  border-radius: 4px;
}
.stm-leader { width: 220px; border-color: var(--bronze); }

.stm-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 14px 12px 12px;
  background: none;
  border: 0;
  color: inherit;
  font: inherit;
  text-align: center;
  cursor: pointer;
}
.stm-card:hover .stm-name { color: var(--bronze-light); }

.stm-sigil {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 1px solid var(--umbra-line);
  background: var(--umbra-deep);
  font-family: var(--font-display);
  font-size: 1.25rem;
  font-weight: 600;
  color: var(--stone);
}
.stm-leader .stm-sigil {
  width: 56px;
  height: 56px;
  font-size: 1.6rem;
  border: 2px solid var(--bronze);
  color: var(--bronze-light);
}
.stm-heir .stm-sigil { border: 2px solid var(--bronze); color: var(--bone); }
.stm-child .stm-sigil { width: 36px; height: 36px; font-size: 1rem; }

.stm-text {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 0;
}
.stm-name {
  font-family: var(--font-display);
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.25;
  color: var(--bone);
  transition: color 0.15s;
}
.stm-leader .stm-name { font-size: 1.12rem; }
.stm-role { font-size: 0.88rem; color: var(--stone); }
.stm-heir .stm-role { color: var(--bronze-light); }
.stm-meta { font-size: 0.85rem; color: var(--stone); }
.stm-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-top: 4px;
  font-size: 0.85rem;
  color: var(--verdigris-text);
}
.stm-status-captive { color: var(--minium-text); }

/* Deceased link: quiet, no actions */
.stm-dead {
  width: auto;
  min-width: 150px;
  background: transparent;
  border-style: dashed;
}
.stm-dead .stm-card { padding: 8px 14px; }
.stm-dead .stm-name { font-size: 0.92rem; color: var(--stone); }
.stm-dead .stm-role { font-size: 0.8rem; }

.stm-actions {
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--umbra-line);
}
.stm-action {
  padding: 7px 10px;
  background: none;
  border: 0;
  color: var(--bronze-light);
  font-family: var(--font-text);
  font-size: 0.88rem;
  cursor: pointer;
}
.stm-action + .stm-action { border-top: 1px solid rgba(90, 72, 56, 0.5); }
.stm-action:hover:not(:disabled) { background: var(--umbra-light); }
.stm-action:disabled { color: var(--stone); opacity: 0.6; cursor: not-allowed; }

/* ── Vacant place (adoption) ─────────────────────────────────────── */
.stm-vacant-card {
  width: 184px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 14px 12px;
  background: transparent;
  border: 1px dashed var(--umbra-line);
  border-radius: 4px;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.stm-vacant-card .stm-name { font-family: var(--font-text); color: var(--bronze-light); }
.stm-vacant-card:hover { border-color: var(--bronze); background: rgba(184, 134, 59, 0.06); }
.stm-gold { color: var(--gold); }
.stm-vacant-sigil {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: 1px dashed var(--bronze);
  color: var(--bronze-light);
  font-size: 1.3rem;
  line-height: 1;
}

/* ── Narrow screens: indented list, one generation per step ──────── */
@media (max-width: 640px) {
  .stm-children {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-left: 22px;
    padding: 10px 0 0 16px;
    border-left: 1px solid var(--umbra-line);
  }
  .stm-children::before { display: none; }
  .stm-node { align-items: stretch; padding: 0; }
  .stm-children > .stm-node { padding-top: 0; }
  .stm-children > .stm-node::after { display: none; }
  .stm-children > .stm-node::before,
  .stm-children > .stm-node:first-child::before,
  .stm-children > .stm-node:only-child::before {
    display: block;
    top: 30px;
    right: 100%;
    width: 16px;
    height: 0;
    border-top: 1px solid var(--umbra-line);
  }
  .stm-children > .stm-vacant::before { border-top-style: dashed; }
  .stm-person, .stm-leader, .stm-vacant-card, .stm-dead { width: 100%; }
  .stm-card, .stm-vacant-card { flex-direction: row; text-align: left; padding: 12px; gap: 12px; }
  .stm-dead .stm-card { padding: 8px 12px; }
  .stm-text { align-items: flex-start; }
  .stm-sigil { flex-shrink: 0; }
  .stm-actions { flex-direction: row; flex-wrap: wrap; }
  .stm-action { flex: 1 1 auto; }
  .stm-action + .stm-action { border-top: 0; border-left: 1px solid rgba(90, 72, 56, 0.5); }
}
</style>
