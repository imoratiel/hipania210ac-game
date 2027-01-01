<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h1 class="adm-title">Reportes de error</h1>
        <p class="adm-sub">{{ total === 1 ? '1 reporte' : `${total} reportes` }} con los filtros actuales</p>
      </div>
      <button type="button" class="adm-btn adm-btn--quiet" @click="load" :disabled="loading">
        <span :class="{ 'adm-spin': loading }" v-html="iconSvg('refresh', 16)"></span> Actualizar
      </button>
    </header>

    <!-- Report detail -->
    <article v-if="selected" class="adm-card bug-detail">
      <div>
        <button type="button" class="adm-btn adm-btn--quiet adm-btn--sm" @click="selected = null">
          <span class="bug-back" v-html="iconSvg('chevron', 14)"></span> Volver a la lista
        </button>
      </div>

      <header class="bug-detail-head">
        <div>
          <h2 class="adm-name bug-who">{{ selected.display_name || selected.username || 'Anónimo' }}</h2>
          <p class="adm-sub">{{ fmtDate(selected.created_at) }}</p>
        </div>
        <span class="adm-tag" :class="statusCls(selected.status)">{{ selected.status }}</span>
      </header>

      <p class="bug-message">{{ selected.message || 'El jugador no escribió ningún texto.' }}</p>

      <a v-if="selected.image_path" :href="`/uploads${selected.image_path}`" target="_blank" rel="noopener" class="bug-img-link">
        <img :src="`/uploads${selected.image_path}`" class="bug-img" alt="Captura adjunta al reporte" />
      </a>

      <div class="adm-field">
        <span class="adm-label" id="bug-status-label">Estado</span>
        <div class="adm-seg" role="radiogroup" aria-labelledby="bug-status-label">
          <button v-for="s in STATUSES" :key="s.value" type="button" role="radio" class="adm-seg-btn"
            :aria-checked="selected.status === s.value" :disabled="saving" @click="setStatus(selected, s.value)">
            {{ s.value }}
          </button>
        </div>
      </div>
    </article>

    <template v-else>
      <div class="adm-field">
        <span class="adm-label" id="bug-filter-label">Mostrar</span>
        <div class="adm-seg" role="group" aria-labelledby="bug-filter-label">
          <button v-for="s in STATUSES" :key="s.value" type="button" class="adm-seg-btn"
            :aria-pressed="activeStatuses.includes(s.value)" @click="toggleStatus(s.value)">
            {{ s.value }}
          </button>
        </div>
      </div>

      <section class="adm-card adm-card--flush">
        <p v-if="loading && !reports.length" class="adm-empty">Cargando reportes…</p>
        <p v-else-if="reports.length === 0" class="adm-empty">No hay reportes con estos estados. Marca otro filtro para ver más.</p>
        <div v-else class="adm-table-wrap">
          <table class="adm-table">
            <thead>
              <tr>
                <SortTh :sort="reportSort" col="created_at">Fecha</SortTh>
                <SortTh :sort="reportSort" col="player">Jugador</SortTh>
                <SortTh :sort="reportSort" col="message">Mensaje</SortTh>
                <SortTh :sort="reportSort" col="status">Estado</SortTh>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in reports" :key="r.id" class="adm-row-link" @click="selected = r">
                <td class="muted">{{ fmtDate(r.created_at) }}</td>
                <td class="adm-name">{{ r.display_name || r.username || 'Anónimo' }}</td>
                <td>
                  <button type="button" class="bug-open" @click.stop="selected = r">
                    {{ excerpt(r.message) }}
                    <span v-if="r.image_path" class="bug-has-img">Con captura</span>
                  </button>
                </td>
                <td><span class="adm-tag" :class="statusCls(r.status)">{{ r.status }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
        <nav v-if="totalPages > 1" class="adm-pager" aria-label="Páginas">
          <button type="button" class="adm-icon-btn" :disabled="page === 1" @click="changePage(page - 1)" aria-label="Página anterior">
            <span class="bug-back" v-html="iconSvg('chevron', 16)"></span>
          </button>
          <span>Página {{ page }} de {{ totalPages }}</span>
          <button type="button" class="adm-icon-btn" :disabled="page === totalPages" @click="changePage(page + 1)" aria-label="Página siguiente">
            <span class="bug-fwd" v-html="iconSvg('chevron', 16)"></span>
          </button>
        </nav>
      </section>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import axios from 'axios'
import { iconSvg } from '../../utils/icons.js'
import SortTh from '../SortTh.vue'
import { useTableSort } from '../useTableSort.js'

const STATUSES = [
  { value: 'Nuevo',                tag: 'adm-tag--bad'  },
  { value: 'Pendiente de arreglo', tag: 'adm-tag--warn' },
  { value: 'Corregido',            tag: 'adm-tag--ok'   },
  { value: 'Descartado',           tag: ''              },
]

const activeStatuses = ref(['Nuevo', 'Pendiente de arreglo', 'Corregido'])
const reports  = ref([])
const total    = ref(0)
const page     = ref(1)
const loading  = ref(false)
const saving   = ref(false)
const selected = ref(null)

const PER_PAGE   = 20
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / PER_PAGE)))

// Sorted by the server (paginated). Until a header is clicked: open reports first, newest first
const reportSort = useTableSort({
  columns: { created_at: { first: 'desc' } },
  onChange: () => { page.value = 1; load() },
})

async function load() {
  loading.value = true
  try {
    const { data } = await axios.get('/api/admin/bug-reports', {
      params: {
        status: activeStatuses.value.join(','), page: page.value,
        ...(reportSort.key.value ? { sort: reportSort.key.value, dir: reportSort.dir.value } : {}),
      },
      withCredentials: true,
    })
    if (data.success) {
      reports.value = data.reports
      total.value   = data.total
    }
  } finally {
    loading.value = false
  }
}

function toggleStatus(s) {
  const idx = activeStatuses.value.indexOf(s)
  if (idx >= 0) {
    if (activeStatuses.value.length > 1) activeStatuses.value.splice(idx, 1)
  } else {
    activeStatuses.value.push(s)
  }
  page.value = 1
  load()
}

function changePage(p) { page.value = p; load() }

async function setStatus(report, status) {
  if (report.status === status) return
  saving.value = true
  try {
    const { data } = await axios.patch(
      `/api/admin/bug-reports/${report.id}/status`,
      { status },
      { withCredentials: true }
    )
    if (data.success) {
      report.status = status
      const inList = reports.value.find(r => r.id === report.id)
      if (inList) inList.status = status
    }
  } finally {
    saving.value = false
  }
}

function fmtDate(iso) {
  const d = new Date(iso)
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
    + ', ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
}

function statusCls(s) { return STATUSES.find(x => x.value === s)?.tag ?? '' }

function excerpt(m) { return m ? (m.length > 110 ? m.slice(0, 110) + '…' : m) : 'Sin texto' }

onMounted(load)
</script>

<style scoped>
.bug-back { display: inline-flex; transform: rotate(180deg); }
.bug-fwd  { display: inline-flex; }
.bug-open { padding: 0; background: none; border: 0; text-align: left; cursor: pointer; line-height: 1.4; }
.bug-has-img { display: inline-block; margin-left: 8px; font-size: 0.84rem; color: var(--bronze-light); }

.bug-detail-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.bug-who { font-size: 1.3rem; }
.bug-message {
  padding: 16px 18px; background: var(--umbra-deep); border-left: 3px solid var(--umbra-line);
  white-space: pre-wrap; line-height: 1.6; max-width: 75ch;
}
.bug-img-link { align-self: flex-start; }
.bug-img { display: block; max-width: 100%; max-height: 480px; border: 1px solid var(--umbra-line); border-radius: 3px; }
</style>
