<template>
  <div class="chg-overlay" @click.self="$emit('close')" @keydown.esc="$emit('close')">
    <div class="chg" role="dialog" aria-modal="true" aria-labelledby="chg-title">

      <header class="chg-head">
        <div>
          <h1 id="chg-title" class="chg-title">Novedades</h1>
          <p class="chg-sub">Lo que ha cambiado en las últimas versiones del juego.</p>
        </div>
        <button type="button" class="chg-close" ref="closeBtn" @click="$emit('close')" aria-label="Cerrar las novedades" v-html="iconSvg('close', 18)"></button>
      </header>

      <div class="chg-body">
        <p v-if="loading" class="chg-state">Cargando las novedades…</p>
        <p v-else-if="error" class="chg-state chg-state--err">{{ error }}</p>
        <p v-else-if="releases.length === 0" class="chg-state">Todavía no hay ninguna versión publicada.</p>

        <ol v-else class="chg-list">
          <li v-for="(r, i) in releases" :key="r.version" class="chg-release" :class="{ 'is-latest': i === 0 }">
            <div class="chg-when">
              <span class="chg-version">Versión {{ r.version }}</span>
              <span v-if="r.date" class="chg-date">{{ fmtDate(r.date) }}</span>
              <span v-if="i === 0" class="chg-latest">La que estás jugando</span>
            </div>

            <div class="chg-entries">
              <section v-for="s in r.sections" :key="s.title" class="chg-section" :class="`chg-kind-${s.kind}`">
                <h2 class="chg-section-title">{{ s.label }}</h2>
                <ul class="chg-items">
                  <li v-for="(item, j) in s.items" :key="j">{{ item }}</li>
                </ul>
              </section>
              <p v-if="!r.sections.length" class="chg-none">Cambios internos, sin efecto en la partida.</p>
            </div>
          </li>
        </ol>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, nextTick } from 'vue';
import axios from 'axios';
import { iconSvg } from '../utils/icons.js';

defineEmits(['close']);

const loading  = ref(true);
const error    = ref('');
const releases = ref([]);
const closeBtn = ref(null);

const MONTHS = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];

// release-please section headings → player-facing label and colour
const SECTION_KIND = {
  'nuevas funcionalidades': { kind: 'feat', label: 'Novedades' },
  'features':               { kind: 'feat', label: 'Novedades' },
  'correcciones':           { kind: 'fix',  label: 'Correcciones' },
  'bug fixes':              { kind: 'fix',  label: 'Correcciones' },
};

/** "2026-06-04" → "4 de junio de 2026" */
function fmtDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} de ${MONTHS[m - 1]} de ${y}`;
}

/** "* foo ([abc123](url))" → "Foo" — drops commit links and the trailing hash. */
function cleanItem(line) {
  let t = line.replace(/^\s*[*-]\s+/, '')
    .replace(/\s*\(\[[0-9a-f]{6,}\]\([^)]*\)\)\s*$/i, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

/** Markdown body of one release → [{ kind, label, items }] */
function parseBody(body) {
  const sections = [];
  let current = null;
  for (const line of (body || '').split(/\r?\n/)) {
    const h = line.match(/^#{3,4}\s+(.+)$/);
    if (h) {
      const title = h[1].trim();
      const meta = SECTION_KIND[title.toLowerCase()] ?? { kind: 'other', label: title };
      current = { title, ...meta, items: [] };
      sections.push(current);
    } else if (/^\s*[*-]\s+/.test(line)) {
      if (!current) { current = { title: 'Cambios', kind: 'other', label: 'Cambios', items: [] }; sections.push(current); }
      const item = cleanItem(line);
      if (item) current.items.push(item);
    }
  }
  return sections.filter(s => s.items.length);
}

onMounted(async () => {
  nextTick(() => closeBtn.value?.focus());
  try {
    const { data } = await axios.get('/api/changelog');
    releases.value = (data.releases || []).map(r => ({ ...r, sections: parseBody(r.body) }));
  } catch {
    error.value = 'No se pudieron cargar las novedades. Inténtalo de nuevo en un momento.';
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.chg-overlay {
  position: fixed;
  inset: 0;
  z-index: 9000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(20, 15, 11, 0.7);
}
.chg {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 760px;
  max-height: min(88vh, 860px);
  background: var(--umbra);
  border: 1px solid var(--umbra-line);
  border-radius: 4px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6);
  overflow: hidden;
  font-family: var(--font-text);
  color: var(--bone);
}

.chg-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 22px 16px;
  border-bottom: 1px solid var(--umbra-line);
  flex-shrink: 0;
}
.chg-title { margin: 0; font-family: var(--font-display); font-size: 1.35rem; font-weight: 600; color: var(--bone); }
.chg-sub { margin: 2px 0 0; color: var(--stone); font-size: 0.95rem; }
.chg-close {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  padding: 0;
  background: none;
  border: 1px solid var(--umbra-line);
  border-radius: 3px;
  color: var(--stone);
  cursor: pointer;
}
.chg-close:hover { color: var(--bone); border-color: var(--bronze); }
.chg-close:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 2px; }

.chg-body { flex: 1; overflow-y: auto; padding: 8px 22px 24px; }
.chg-state { margin: 16px 0; padding: 18px 20px; border: 1px dashed var(--umbra-line); border-radius: 4px; color: var(--stone); }
.chg-state--err { color: var(--minium-text); border-color: var(--minium); }

/* Release timeline: version gutter on the left, a rule joining the releases */
.chg-list { list-style: none; margin: 0; padding: 0; }
.chg-release {
  display: grid;
  grid-template-columns: 170px 1fr;
  gap: 24px;
  padding: 22px 0;
  border-bottom: 1px solid var(--umbra-line);
}
.chg-release:last-child { border-bottom: 0; }

.chg-when { display: flex; flex-direction: column; gap: 2px; }
.chg-version { font-family: var(--font-display); font-size: 1.1rem; font-weight: 600; color: var(--bone); }
.chg-date { font-size: 0.9rem; color: var(--stone); }
.chg-latest {
  align-self: flex-start;
  margin-top: 6px;
  padding: 1px 9px;
  border: 1px solid var(--bronze);
  border-radius: 10px;
  font-size: 0.82rem;
  color: var(--bronze-light);
}
.chg-release:not(.is-latest) .chg-version { color: var(--stone); }

.chg-entries { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.chg-section { --kind: var(--stone); padding-left: 14px; border-left: 3px solid var(--kind); }
.chg-kind-feat { --kind: var(--verdigris); }
.chg-kind-fix  { --kind: var(--bronze); }
.chg-section-title { margin: 0 0 4px; font-family: var(--font-text); font-size: 0.95rem; font-weight: 700; color: var(--stone); }
.chg-kind-feat .chg-section-title { color: var(--verdigris-text); }
.chg-kind-fix  .chg-section-title { color: var(--bronze-light); }

.chg-items { margin: 0; padding-left: 18px; line-height: 1.55; }
.chg-items li { margin: 3px 0; color: var(--bone); }
.chg-items li::marker { color: var(--stone); }
.chg-none { margin: 0; color: var(--stone); font-style: italic; }

@media (max-width: 640px) {
  .chg-overlay { padding: 0; }
  .chg { max-height: 100%; height: 100%; border-radius: 0; }
  .chg-release { grid-template-columns: 1fr; gap: 10px; }
  .chg-when { flex-direction: row; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
  .chg-latest { margin-top: 0; }
}
</style>
