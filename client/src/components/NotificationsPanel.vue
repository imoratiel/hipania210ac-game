<template>
  <div class="ntf">

    <div class="ntf-tabs" role="tablist" aria-label="Tipos de aviso">
      <button
        v-for="cat in CATEGORIES"
        :key="cat.key"
        type="button"
        role="tab"
        :aria-selected="activeTab === cat.key"
        class="ntf-tab"
        :class="[`ntf-cat-${cat.slug}`, { active: activeTab === cat.key }]"
        @click="activeTab = cat.key"
      >
        {{ cat.label }}
        <span v-if="unreadByTab[cat.key] > 0" class="ntf-count">{{ unreadByTab[cat.key] }}</span>
      </button>
    </div>

    <p v-if="loading" class="ntf-empty">Recogiendo los avisos de tus territorios…</p>

    <template v-else>
      <p v-if="activeItems.length === 0" class="ntf-empty">{{ activeCategory.empty }}</p>

      <ol v-else class="ntf-list" :class="`ntf-cat-${activeCategory.slug}`">
        <li v-for="notif in parsedItems" :key="notif.id" class="ntf-item" :class="{ 'ntf-unread': notif.unread }">
          <div class="ntf-item-top">
            <time class="ntf-date">{{ turnToGameDate(notif.turn_number) }}</time>
            <span v-if="notif.unread" class="ntf-new">Nuevo</span>
          </div>
          <h4 v-if="notif.title" class="ntf-title" v-html="notif.title"></h4>
          <p v-if="notif.body" class="ntf-body" v-html="notif.body"></p>
          <button v-if="notif.hex" type="button" class="ntf-goto" @click="emit('focusHex', notif.hex)">
            <span v-html="iconSvg('locate', 15)"></span> Ver en el mapa
          </button>
        </li>
      </ol>
    </template>

  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { isValidCell, cellToLatLng } from 'h3-js';
import { iconSvg } from '../utils/icons.js';

const props = defineProps({
  notifications: { type: Array, default: () => [] },
  loading:       { type: Boolean, default: false },
  currentTurn:   { type: Number, default: 0 },
  gameDate:      { type: Object, default: null },
});

// ── Categorías — orden: críticas primero ──────────────────────────────────────
const CATEGORIES = [
  { key: 'Militar',   slug: 'military', label: 'Militar',   empty: 'Ningún aviso militar. Tus ejércitos no han informado de nada.' },
  { key: 'Económico', slug: 'economy',  label: 'Economía',  empty: 'Ningún aviso económico.' },
  { key: 'Impuestos', slug: 'tax',      label: 'Impuestos', empty: 'Aún no ha habido recaudación. Se cobra el día 10 de cada mes.' },
  { key: 'General',   slug: 'general',  label: 'General',   empty: 'Ningún aviso general.' },
];

const validKeys = new Set(CATEGORIES.map(c => c.key));

const MONTHS = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];

const toAstro = ({ year, era }) => era === 'BC' ? -year : year;
const fromAstro = (astro, month, day) => astro < 0
  ? { day, month, year: -astro, era: 'BC' }
  : { day, month, year: astro,  era: 'AD' };

/** Turn number → "12 de marzo de 210 a.C." (1 turn = 1 game day) */
const turnToGameDate = (n) => {
  if (!props.currentTurn || !props.gameDate || !n) return n ? `Turno ${n}` : '';
  const SHIFT = 3000;
  const astro = toAstro(props.gameDate);
  const d = new Date(astro + SHIFT, props.gameDate.month - 1, props.gameDate.day);
  d.setDate(d.getDate() - (props.currentTurn - n));
  const r = fromAstro(d.getFullYear() - SHIFT, d.getMonth() + 1, d.getDate());
  return `${r.day} de ${MONTHS[r.month - 1]} de ${r.year} ${r.era === 'BC' ? 'a.C.' : 'd.C.'}`;
};

const emit = defineEmits(['readTab', 'focusHex']);

// ── Content parsing ───────────────────────────────────────────────────────────
// Server text: "<emoji> **Title**\n\nBody with **bold**, • bullets and
// positions as "lat, lng (h3)" or bare h3 indexes.
const H3_RE    = /\b(8[0-9a-f]{14})\b/i;
const EMOJI_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]\uFE0F?|\u200D/gu;

const extractH3 = (content) => {
  const m = content?.match(H3_RE);
  return m && isValidCell(m[1]) ? m[1] : null;
};

const formatCell = (cell) => {
  try {
    const [lat, lng] = cellToLatLng(cell);
    return `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(2)}° ${lng >= 0 ? 'E' : 'O'}`;
  } catch { return cell; }
};

const escapeHtml = (t) => t.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Plain text → safe HTML: escaped, emojis removed, **bold**, readable positions */
const toHtml = (text) => {
  let t = text.replace(EMOJI_RE, '');
  // "40.123, -6.456 (8a...)" → coordinates only
  t = t.replace(/-?\d+\.\d+,\s*-?\d+\.\d+\s*\((8[0-9a-f]{14})\)/gi, (m, cell) => isValidCell(cell) ? formatCell(cell) : m);
  t = t.replace(/\b(8[0-9a-f]{14})\b/gi, (m, cell) => isValidCell(cell) ? formatCell(cell) : m);
  t = escapeHtml(t)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/^[ \t]+/gm, '');
  return t.trim();
};

/** True for lines written mostly in capitals (old notification headers) */
const SHOUT_RE = /^(?:[A-ZÁÉÍÓÚÜÑ]{3,}(?:\s+[A-ZÁÉÍÓÚÜÑ]{2,})+|[A-ZÁÉÍÓÚÜÑ]{6,})(?=$|[\s(:.,—-])/u;
const isShouting = (line) => SHOUT_RE.test(line);
const toSentenceCase = (line) => {
  const lower = line.toLocaleLowerCase('es-ES');
  return lower.replace(/\p{L}/u, c => c.toLocaleUpperCase('es-ES'));
};

const parseNotification = (n) => {
  const raw = n.content ?? '';
  const lines = raw.split('\n');
  const first = lines[0].replace(EMOJI_RE, '').trim();
  // Title: "**Bold first line**", or an old ALL-CAPS first line ("ESPIONAJE EXITOSO (Turno 12)")
  const titleMatch = first.match(/^\*\*(.+)\*\*$/) ?? (isShouting(first) ? [first, toSentenceCase(first)] : null);
  const title = titleMatch ? toHtml(titleMatch[1]) : '';
  const body  = toHtml(titleMatch ? lines.slice(1).join('\n') : raw).replace(/\n{3,}/g, '\n\n');
  return { id: n.id, turn_number: n.turn_number, unread: !n.is_read, title, body, hex: extractH3(raw) };
};

const activeTab = ref('Militar');

// ── Agrupación ────────────────────────────────────────────────────────────────
const grouped = computed(() =>
  props.notifications.reduce((acc, n) => {
    const key = validKeys.has(n.type) ? n.type : 'General';
    (acc[key] ??= []).push(n);
    return acc;
  }, {})
);

const unreadByTab = computed(() =>
  Object.fromEntries(
    CATEGORIES.map(c => [c.key, (grouped.value[c.key] ?? []).filter(n => !n.is_read).length])
  )
);

const activeCategory = computed(() => CATEGORIES.find(c => c.key === activeTab.value));
const activeItems    = computed(() => grouped.value[activeTab.value] ?? []);
// Items that were unread when first shown keep the "Nuevo" mark while the panel stays open
const seenUnread  = ref(new Set());
const parsedItems = computed(() => activeItems.value.map(n => {
  const p = parseNotification(n);
  p.unread = p.unread || seenUnread.value.has(n.id);
  return p;
}));

// ── Auto-marcar como leídas al ver un tab ─────────────────────────────────────
const markActiveTab = (tabKey) => {
  const hasUnread = (grouped.value[tabKey] ?? []).some(n => !n.is_read);
  if (!hasUnread) return;
  const seen = new Set(seenUnread.value);
  (grouped.value[tabKey] ?? []).forEach(n => { if (!n.is_read) seen.add(n.id); });
  seenUnread.value = seen;
  // Actualizar estado local inmediatamente
  (grouped.value[tabKey] ?? []).forEach(n => { n.is_read = true; });
  emit('readTab', tabKey);
};

// Al cambiar de tab
watch(activeTab, (tabKey) => {
  markActiveTab(tabKey);
});

// Al montar o cuando llegan las notificaciones por primera vez, marcar el tab activo.
// onMounted no es suficiente porque la prop puede llegar vacía y llenarse después.
let initialMarkDone = false;
watch(() => props.notifications, () => {
  if (!initialMarkDone && props.notifications.length > 0) {
    initialMarkDone = true;
    markActiveTab(activeTab.value);
  }
}, { immediate: true });
</script>

<style scoped>
.ntf {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  font-family: var(--font-text);
  color: var(--bone);
}

/* Category colours: military = minium, economy = verdigris, tax = gold (money), general = stone */
.ntf-cat-military { --cat: var(--minium-text); }
.ntf-cat-economy  { --cat: var(--verdigris-text); }
.ntf-cat-tax      { --cat: var(--gold); }
.ntf-cat-general  { --cat: var(--stone); }

.ntf-tabs { display: flex; flex-wrap: wrap; border-bottom: 1px solid var(--umbra-line); flex-shrink: 0; }
.ntf-tab {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 10px 12px;
  margin-bottom: -1px;
  background: none;
  border: 0;
  border-bottom: 2px solid transparent;
  font-family: var(--font-text);
  font-size: 0.98rem;
  color: var(--stone);
  cursor: pointer;
}
.ntf-tab:hover { color: var(--bone); }
.ntf-tab.active { color: var(--bone); font-weight: 700; border-bottom-color: var(--cat); }
.ntf-count {
  min-width: 20px;
  padding: 0 6px;
  border-radius: 10px;
  background: var(--cat);
  color: var(--umbra-deep);
  font-size: 0.78rem;
  font-weight: 700;
  line-height: 19px;
  text-align: center;
}

.ntf-empty { margin: 20px 0; padding: 16px 18px; border: 1px dashed var(--umbra-line); border-radius: 4px; color: var(--stone); line-height: 1.5; }

.ntf-list { list-style: none; margin: 0; padding: 14px 0 0; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
.ntf-item {
  padding: 12px 14px 12px 16px;
  background: var(--umbra);
  border: 1px solid var(--umbra-line);
  border-left: 3px solid var(--umbra-line);
  border-radius: 4px;
}
.ntf-item.ntf-unread { border-left-color: var(--cat); }
.ntf-item-top { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; margin-bottom: 4px; }
.ntf-date { font-size: 0.82rem; color: var(--stone); }
.ntf-new { font-size: 0.8rem; font-weight: 700; color: var(--cat); }
.ntf-title { margin: 0 0 4px; font-family: var(--font-text); font-size: 1rem; font-weight: 700; color: var(--bone); line-height: 1.35; }
.ntf-body { margin: 0; white-space: pre-line; font-size: 0.92rem; line-height: 1.5; color: var(--bone); }
.ntf-body :deep(strong), .ntf-title :deep(strong) { font-weight: 700; color: var(--bone); }
.ntf-goto {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  padding: 5px 10px;
  background: transparent;
  border: 1px solid var(--umbra-line);
  border-radius: 3px;
  font-family: var(--font-text);
  font-size: 0.88rem;
  color: var(--bronze-light);
  cursor: pointer;
}
.ntf-goto > span { display: inline-flex; color: inherit; }
.ntf-goto:hover { border-color: var(--bronze); background: var(--umbra-light); }
</style>
