<template>
  <Teleport to="body">
    <Transition name="bsm-fade">
      <div v-if="show" class="bsm-backdrop" @click.self="$emit('close')">
        <div
          class="bsm-box"
          :class="`bsm-${resultKey}`"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bsm-verdict"
        >
          <!-- Verdict -->
          <header class="bsm-header">
            <span class="bsm-seal" v-html="iconSvg('attack', 26)"></span>
            <div class="bsm-heading">
              <h2 id="bsm-verdict" class="bsm-verdict">{{ verdictLabel }}</h2>
              <p v-if="place" class="bsm-place">{{ place }}</p>
            </div>
          </header>

          <!-- Both sides, face to face -->
          <div class="bsm-sides">
            <section class="bsm-side bsm-side-own" aria-label="Tus bajas">
              <h3 class="bsm-side-name">Tus tropas</h3>
              <p class="bsm-total">
                <strong>{{ fmt(battle.attacker_losses) }}</strong>
                {{ lossWord(battle.attacker_losses) }}
              </p>
              <ul v-if="ownRows.length" class="bsm-units">
                <li v-for="row in ownRows" :key="row.nombre" :class="{ 'bsm-unit-zero': !row.perdidos }">
                  <span class="bsm-unit-name">{{ row.nombre }}</span>
                  <span class="bsm-unit-loss">{{ row.perdidos ? `−${fmt(row.perdidos)}` : 'sin bajas' }}</span>
                </li>
              </ul>
            </section>

            <section class="bsm-side bsm-side-enemy" :aria-label="`Bajas de ${enemyName}`">
              <h3 class="bsm-side-name bsm-proper">{{ enemyName }}</h3>
              <p class="bsm-total">
                <strong>{{ fmt(battle.defender_losses) }}</strong>
                {{ lossWord(battle.defender_losses) }}<template v-if="battle.militia_count">
                  de {{ fmt(battle.militia_count) }} milicianos</template>
              </p>
              <ul v-if="enemyRows.length" class="bsm-units">
                <li v-for="row in enemyRows" :key="row.nombre" :class="{ 'bsm-unit-zero': !row.perdidos }">
                  <span class="bsm-unit-name">{{ row.nombre }}</span>
                  <span class="bsm-unit-loss">{{ row.perdidos ? `−${fmt(row.perdidos)}` : 'sin bajas' }}</span>
                </li>
              </ul>
            </section>
          </div>

          <!-- Aftermath -->
          <div class="bsm-aftermath">
            <p v-if="message" class="bsm-message">{{ message }}</p>
            <dl v-if="lootItems.length || battle.experience_gained > 0" class="bsm-gains">
              <div v-if="lootItems.length" class="bsm-gain">
                <dt>Botín</dt>
                <dd>
                  <span v-for="item in lootItems" :key="item.label" class="bsm-loot-item">
                    {{ item.label }} <strong :class="{ 'bsm-gold': item.key === 'gold' }">{{ fmt(item.value) }}</strong>
                  </span>
                </dd>
              </div>
              <div v-if="battle.experience_gained > 0" class="bsm-gain">
                <dt>Experiencia</dt>
                <dd><strong>+{{ fmt(battle.experience_gained) }}</strong></dd>
              </div>
            </dl>
          </div>

          <footer class="bsm-footer">
            <button ref="closeBtn" type="button" class="bsm-btn" @click="$emit('close')">Cerrar</button>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, watch, nextTick, ref, onUnmounted } from 'vue';
import * as h3 from 'h3-js';
import { iconSvg } from '../utils/icons.js';

const props = defineProps({
  show:   { type: Boolean, default: false },
  battle: { type: Object,  default: () => ({}) }
});
const emit = defineEmits(['close']);

const closeBtn = ref(null);

// Strip emoji the server still puts in labels and messages (the panel uses its own iconography)
const EMOJI_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]\uFE0F?/gu;
const clean = (text) => (text ?? '').replace(EMOJI_RE, '').replace(/\s{2,}/g, ' ').trim();

const fmt = (n) => Number(n || 0).toLocaleString('es-ES', { useGrouping: 'always' });
const lossWord = (n) => (Number(n) === 1 ? 'baja' : 'bajas');

const resultKey = computed(() => (['victory', 'defeat', 'draw'].includes(props.battle?.result)
  ? props.battle.result
  : 'draw'));

const verdictLabel = computed(() => ({
  victory: 'Victoria',
  defeat:  'Derrota',
  draw:    'Tablas',
}[resultKey.value]));

const H3_RE = /^[0-9a-fA-F]{15,16}$/;
const formatCell = (cell) => {
  const [lat, lng] = h3.cellToLatLng(cell);
  return `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(2)}° ${lng >= 0 ? 'E' : 'O'}`;
};

// Army attacks send fief_name as `<h3> · vs "<army>"`; conquests send the fief name
const parsedFief = computed(() => {
  const raw = props.battle?.fief_name ?? '';
  const vs = raw.match(/^([0-9a-fA-F]{15,16})\s*·\s*vs\s*"(.*)"$/);
  if (vs) return { cell: vs[1], name: null, opponent: vs[2] };
  if (H3_RE.test(raw)) return { cell: raw, name: null, opponent: null };
  return { cell: null, name: raw || null, opponent: null };
});

const place = computed(() => {
  const { cell, name } = parsedFief.value;
  if (name) return `Batalla en ${name}`;
  if (cell) return `Batalla en ${formatCell(cell)}`;
  return '';
});

const enemyName = computed(() => {
  const label = clean(props.battle?.defender_label);
  if (label) return label;
  if (parsedFief.value.opponent) return parsedFief.value.opponent;
  return parsedFief.value.name ? `Milicia de ${parsedFief.value.name}` : 'Milicia del feudo';
});

// Messages may name cells by raw H3 index (e.g. retreat targets): show coordinates instead
const message = computed(() => clean(props.battle?.message)
  .replace(/\b[0-9a-fA-F]{15}\b/g, (cell) => (h3.isValidCell(cell) ? formatCell(cell) : cell)));

/**
 * Groups loss rows by unit name and sorts the hardest hit first.
 * @param {Array<{nombre:string, perdidos:number}>} rows
 */
function groupLosses(rows = []) {
  const map = new Map();
  for (const row of rows) {
    const existing = map.get(row.nombre);
    if (existing) existing.perdidos += row.perdidos;
    else          map.set(row.nombre, { nombre: row.nombre, perdidos: row.perdidos });
  }
  return [...map.values()].sort((a, b) => b.perdidos - a.perdidos);
}

const ownRows   = computed(() => groupLosses(props.battle?.desglose?.Atacante));
const enemyRows = computed(() => groupLosses(props.battle?.desglose?.Milicia));

// Army attacks: loot = { gold, food, wood }. Conquests: loot = { armyGains: { gold_stored, food_stored } }
const lootItems = computed(() => {
  const loot = props.battle?.loot;
  if (!loot) return [];
  const src = loot.armyGains
    ? { gold: loot.armyGains.gold_stored, food: loot.armyGains.food_stored }
    : loot;
  return [
    { key: 'gold', label: 'Oro',    value: src.gold },
    { key: 'food', label: 'Comida', value: src.food },
    { key: 'wood', label: 'Madera', value: src.wood },
  ].filter(item => Number(item.value) > 0);
});

// ── Keyboard: Escape closes, focus lands on the close button ──────────────
const handleEsc = (e) => { if (e.key === 'Escape') emit('close'); };
watch(() => props.show, async (val) => {
  if (val) {
    document.addEventListener('keydown', handleEsc);
    await nextTick();
    closeBtn.value?.focus();
  } else {
    document.removeEventListener('keydown', handleEsc);
  }
});
onUnmounted(() => document.removeEventListener('keydown', handleEsc));
</script>

<style scoped>
.bsm-fade-enter-active, .bsm-fade-leave-active { transition: opacity 0.2s ease; }
.bsm-fade-enter-from, .bsm-fade-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .bsm-fade-enter-active, .bsm-fade-leave-active { transition: none; }
}

.bsm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(20, 15, 11, 0.72);
}

/* The result colour lives in one variable: seal, verdict and top edge */
.bsm-box {
  --result: var(--bronze-light);
  width: 100%;
  max-width: 520px;
  max-height: calc(100vh - 32px);
  overflow-y: auto;
  background: var(--umbra);
  border: 1px solid var(--umbra-line);
  border-top: 4px solid var(--result);
  border-radius: 4px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.55);
  color: var(--bone);
  font-family: var(--font-text);
}
.bsm-victory { --result: var(--verdigris-text); }
.bsm-defeat  { --result: var(--minium-text); }
.bsm-draw    { --result: var(--bronze-light); }

/* ── Verdict ──────────────────────────────────────────────────────────── */
.bsm-header {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 22px 24px 18px;
}
.bsm-seal {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  border: 2px solid var(--result);
  border-radius: 50%;
  color: var(--result);
  background: var(--umbra-deep);
}
.bsm-heading { min-width: 0; }
.bsm-verdict {
  margin: 0;
  font-family: var(--font-text);
  font-size: 2.1rem;
  font-weight: 700;
  line-height: 1;
  color: var(--result);
}
.bsm-place {
  margin: 6px 0 0;
  font-size: 0.92rem;
  color: var(--stone);
}

/* ── Sides ────────────────────────────────────────────────────────────── */
.bsm-sides {
  display: grid;
  grid-template-columns: 1fr 1fr;
  border-top: 1px solid var(--umbra-line);
  border-bottom: 1px solid var(--umbra-line);
}
.bsm-side {
  min-width: 0;
  padding: 16px 20px 18px;
  border-left: 3px solid transparent;
}
.bsm-side + .bsm-side { border-left-color: var(--minium); }
.bsm-side-own { border-left-color: var(--verdigris); }

.bsm-side-name {
  margin: 0 0 6px;
  font-family: var(--font-text);
  font-size: 0.95rem;
  font-weight: 500;
  color: var(--stone);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bsm-proper { font-family: var(--font-display); font-size: 0.9rem; }

.bsm-total {
  margin: 0 0 12px;
  font-size: 0.92rem;
  color: var(--stone);
}
.bsm-total strong {
  display: block;
  font-size: 1.9rem;
  font-weight: 700;
  line-height: 1.1;
  color: var(--bone);
}

.bsm-units {
  list-style: none;
  margin: 0;
  padding: 0;
}
.bsm-units li {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 5px 0;
  border-top: 1px solid rgba(90, 72, 56, 0.45);
  font-size: 0.9rem;
}
.bsm-unit-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bsm-unit-loss { flex-shrink: 0; font-weight: 700; }
.bsm-unit-zero { color: var(--stone); }
.bsm-unit-zero .bsm-unit-loss { font-weight: 400; font-style: italic; }

/* ── Aftermath ────────────────────────────────────────────────────────── */
.bsm-aftermath { padding: 16px 24px 4px; }
.bsm-aftermath:empty { display: none; }
.bsm-message {
  margin: 0 0 12px;
  font-size: 1rem;
  line-height: 1.45;
  color: var(--bone);
}
.bsm-gains { margin: 0 0 12px; }
.bsm-gain {
  display: flex;
  gap: 12px;
  padding: 4px 0;
  font-size: 0.92rem;
}
.bsm-gain dt { width: 92px; flex-shrink: 0; color: var(--stone); }
.bsm-gain dd { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 16px; }
.bsm-gain strong { color: var(--bone); }
.bsm-gain strong.bsm-gold { color: var(--gold); }

/* ── Footer ───────────────────────────────────────────────────────────── */
.bsm-footer {
  display: flex;
  justify-content: flex-end;
  padding: 8px 24px 20px;
}
.bsm-btn {
  min-width: 120px;
  padding: 9px 22px;
  background: var(--bronze);
  border: 1px solid var(--bronze);
  border-radius: 3px;
  color: var(--umbra-deep);
  font-family: var(--font-text);
  font-size: 0.95rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s;
}
.bsm-btn:hover { background: var(--bronze-light); border-color: var(--bronze-light); }

/* ── Mobile: sides stack ──────────────────────────────────────────────── */
@media (max-width: 480px) {
  .bsm-backdrop { padding: 8px; align-items: flex-end; }
  .bsm-header { padding: 18px 18px 14px; }
  .bsm-seal { width: 46px; height: 46px; }
  .bsm-verdict { font-size: 1.8rem; }
  .bsm-sides { grid-template-columns: 1fr; }
  .bsm-side + .bsm-side { border-top: 1px solid var(--umbra-line); }
  .bsm-aftermath { padding: 14px 18px 4px; }
  .bsm-footer { padding: 8px 18px 18px; }
  .bsm-btn { width: 100%; }
}
</style>
